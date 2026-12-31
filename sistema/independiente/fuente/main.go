// Sistema de gestión: programa local. Sirve la página y guarda los datos en la carpeta "datos", un archivo JSON por registro.
package main

import (
	"archive/zip"
	"bufio"
	"bytes"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"html/template"
	"io"
	"io/fs"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"
)

//go:embed web
var web embed.FS

type usuario struct {
	ID, Nombre, Sal, Clave string
	Admin                  bool
}
type doc struct {
	P string          `json:"p"`
	D json.RawMessage `json:"d"`
	N int64           `json:"n"`
}

var (
	mu       sync.Mutex
	raiz     string // carpeta de datos
	docs     = map[string]doc{}
	sec      int64
	usuarios []usuario
	sesiones = map[string]string{} // huella del pase -> id de usuario
	oyentes  = map[chan []byte]string{}
	fallos   = map[string][]time.Time{}
	puerto   int
	demo     bool // la carpeta trae demo.json: datos inventados, con su propio puerto
	rutaOK   = regexp.MustCompile(`^(productos|contactos|registro)/[a-z0-9-]{1,64}$`)
	cuentas  = template.Must(template.ParseFS(web, "web/cuentas.html"))
)

// guardarArchivo nunca deja un archivo a medio escribir, aunque se corte la luz.
func guardarArchivo(ruta string, b []byte) error {
	f, err := os.CreateTemp(filepath.Dir(ruta), "tmp-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(b)
	if err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	return os.Rename(f.Name(), ruta)
}

func cargar() error {
	for _, c := range []string{"productos", "contactos", "registro"} {
		if err := os.MkdirAll(filepath.Join(raiz, c), 0o700); err != nil {
			return err
		}
		l, err := os.ReadDir(filepath.Join(raiz, c))
		if err != nil {
			return err
		}
		for _, f := range l {
			id, esJSON := strings.CutSuffix(f.Name(), ".json")
			if !esJSON || !rutaOK.MatchString(c+"/"+id) {
				continue
			}
			ruta := filepath.Join(raiz, c, f.Name())
			b, err := os.ReadFile(ruta)
			if err != nil {
				return err
			}
			var x map[string]any
			if json.Unmarshal(b, &x) != nil || x == nil {
				return fmt.Errorf("el archivo %s está dañado. Recupéralo de la última copia de seguridad", ruta)
			}
			sec++
			docs[c+"/"+id] = doc{c + "/" + id, b, sec}
		}
	}
	if demo {
		if err := ponerAlDia(); err != nil {
			return err
		}
	}
	b, err := os.ReadFile(filepath.Join(raiz, "usuarios.json"))
	if errors.Is(err, fs.ErrNotExist) {
		if len(docs) > 0 {
			fmt.Println("  Aviso: hay datos guardados pero ningún usuario. Se pedirá crear el administrador.")
		}
		return nil
	}
	if err != nil {
		return err
	}
	if err := json.Unmarshal(b, &usuarios); err != nil {
		return fmt.Errorf("usuarios.json está dañado. Recupéralo de la última copia de seguridad")
	}
	return nil
}

// ponerAlDia corre las fechas de la demostración para que el último día sea siempre hoy.
func ponerAlDia() error {
	marca := filepath.Join(raiz, "demo.json")
	b, err := os.ReadFile(marca)
	if err != nil {
		return err
	}
	var x struct{ Dia string }
	if err := json.Unmarshal(b, &x); err != nil {
		return fmt.Errorf("demo.json está dañado. Vuelve a extraer la carpeta de la demostración")
	}
	base, err := time.Parse(time.DateOnly, x.Dia)
	if err != nil {
		return err
	}
	hoy, _ := time.Parse(time.DateOnly, time.Now().Format(time.DateOnly))
	dias := int(hoy.Sub(base).Hours() / 24)
	if dias <= 0 {
		return nil
	}
	correr := func(m map[string]any) {
		for _, k := range []string{"ts", "costoTs"} {
			if v, ok := m[k].(float64); ok {
				m[k] = int64(v) + int64(dias)*86400000
			}
		}
		if v, ok := m["para"].(string); ok {
			if t, err := time.Parse(time.DateOnly, v); err == nil {
				m["para"] = t.AddDate(0, 0, dias).Format(time.DateOnly)
			}
		}
	}
	for p, d := range docs {
		var m map[string]any
		if err := json.Unmarshal(d.D, &m); err != nil {
			return err
		}
		correr(m)
		if l, ok := m["ops"].([]any); ok {
			for _, o := range l {
				if om, ok := o.(map[string]any); ok {
					correr(om)
				}
			}
		}
		if d.D, err = json.Marshal(m); err != nil {
			return err
		}
		if err := guardarArchivo(filepath.Join(raiz, filepath.FromSlash(p)+".json"), d.D); err != nil {
			return err
		}
		docs[p] = d
	}
	b, _ = json.Marshal(map[string]string{"dia": hoy.Format(time.DateOnly)})
	return guardarArchivo(marca, b)
}

func azar() string { b := make([]byte, 24); rand.Read(b); return hex.EncodeToString(b) }
func huella(s string) string {
	h := sha256.Sum256([]byte(s))
	return hex.EncodeToString(h[:])
}
func derivar(clave, sal string) string {
	k, err := pbkdf2.Key(sha256.New, clave, []byte(sal), 600000, 32)
	if err != nil {
		panic(err)
	}
	return hex.EncodeToString(k)
}

// Las cookies no distinguen puertos: sin esto, entrar a la demo cerraría la sesión del sistema real.
func pase() string { return fmt.Sprintf("pase%d", puerto) }

func quien(r *http.Request) *usuario {
	c, err := r.Cookie(pase())
	if err != nil {
		return nil
	}
	mu.Lock()
	defer mu.Unlock()
	id, ok := sesiones[huella(c.Value)]
	if !ok {
		return nil
	}
	for _, u := range usuarios {
		if u.ID == id {
			return &u
		}
	}
	return nil
}

func responder(w http.ResponseWriter, x any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(x)
}
func nombres() map[string]string {
	m := map[string]string{}
	for _, u := range usuarios {
		m[u.ID] = u.Nombre
	}
	return m
}

type vista struct {
	Modo, Titulo, Texto, Error, Boton string
	Usuarios                          []usuario
	Dirs                              []string
}

func mostrar(w http.ResponseWriter, v vista) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	if v.Error != "" {
		w.WriteHeader(http.StatusBadRequest)
	}
	cuentas.Execute(w, v)
}
func direcciones() (l []string) {
	a, _ := net.InterfaceAddrs()
	for _, x := range a {
		if n, ok := x.(*net.IPNet); ok && n.IP.To4() != nil && n.IP.IsPrivate() {
			l = append(l, fmt.Sprintf("http://%s:%d", n.IP, puerto))
		}
	}
	return
}
func ip(r *http.Request) string { h, _, _ := net.SplitHostPort(r.RemoteAddr); return h }
func local(r *http.Request) bool {
	i := net.ParseIP(ip(r))
	return i != nil && i.IsLoopback()
}

func abrirSesion(w http.ResponseWriter, r *http.Request, id string) {
	p := azar()
	mu.Lock()
	sesiones[huella(p)] = id
	mu.Unlock()
	http.SetCookie(w, &http.Cookie{Name: pase(), Value: p, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode, MaxAge: 30 * 86400})
	http.Redirect(w, r, "/", http.StatusSeeOther)
}

// ponerUsuario crea una persona o le cambia la contraseña si el nombre ya existe.
func ponerUsuario(nombre, clave string, admin bool) (string, string) {
	nombre = strings.TrimSpace(nombre)
	if nombre == "" || len(nombre) > 80 {
		return "", "Escribe un nombre."
	}
	if len([]rune(clave)) < 8 || len(clave) > 200 {
		return "", "La contraseña debe tener al menos 8 caracteres."
	}
	sal := azar()
	k := derivar(clave, sal)
	mu.Lock()
	defer mu.Unlock()
	if admin && len(usuarios) > 0 {
		return "", "El administrador ya existe."
	}
	n := append([]usuario{}, usuarios...)
	i := -1
	for j := range n {
		if strings.EqualFold(n[j].Nombre, nombre) {
			i = j
		}
	}
	if i < 0 {
		n = append(n, usuario{ID: "u" + azar()[:12], Nombre: nombre, Admin: admin})
		i = len(n) - 1
	}
	n[i].Sal, n[i].Clave = sal, k
	if e := guardarUsuarios(n); e != "" {
		return "", e
	}
	if !n[i].Admin {
		cerrarSesiones(n[i].ID)
	}
	return n[i].ID, ""
}
func guardarUsuarios(n []usuario) string {
	b, _ := json.MarshalIndent(n, "", " ")
	if guardarArchivo(filepath.Join(raiz, "usuarios.json"), b) != nil {
		return "No se pudo guardar en el disco."
	}
	usuarios = n
	return ""
}
func cerrarSesiones(id string) {
	for k, v := range sesiones {
		if v == id {
			delete(sesiones, k)
		}
	}
	for c, u := range oyentes {
		if u == id {
			delete(oyentes, c)
			close(c)
		}
	}
}

func entrar(w http.ResponseWriter, r *http.Request) {
	mu.Lock()
	vacio := len(usuarios) == 0
	mu.Unlock()
	if vacio {
		v := vista{Modo: "crear", Titulo: "Crear el administrador", Texto: "Es la primera vez que se abre el sistema. Elige tu nombre y una contraseña de al menos 8 caracteres. Anótala: no se puede recuperar.", Boton: "Empezar"}
		if !local(r) {
			mostrar(w, vista{Modo: "nada", Titulo: "Falta un paso", Texto: "Primero crea el administrador en la computadora donde está instalado el programa."})
			return
		}
		if r.Method == "POST" {
			id, e := ponerUsuario(r.FormValue("nombre"), r.FormValue("clave"), true)
			if e == "" {
				abrirSesion(w, r, id)
				return
			}
			v.Error = e
		}
		mostrar(w, v)
		return
	}
	v := vista{Modo: "entrar", Titulo: "Sistema de gestión", Boton: "Entrar"}
	if demo {
		v.Texto = "Demostración con datos inventados. Entra con el nombre Demo y la contraseña demo2026."
	}
	if r.Method == "POST" {
		// como máximo 8 intentos fallidos cada 5 minutos por computadora; se cuenta antes de verificar
		mu.Lock()
		var rec []time.Time
		for _, t := range fallos[ip(r)] {
			if time.Since(t) < 5*time.Minute {
				rec = append(rec, t)
			}
		}
		if len(rec) >= 8 {
			mu.Unlock()
			v.Error = "Demasiados intentos. Espera cinco minutos."
			mostrar(w, v)
			return
		}
		fallos[ip(r)] = append(rec, time.Now())
		u := usuario{Sal: "x"}
		for _, x := range usuarios {
			if strings.EqualFold(x.Nombre, strings.TrimSpace(r.FormValue("nombre"))) {
				u = x
			}
		}
		mu.Unlock()
		if subtle.ConstantTimeCompare([]byte(derivar(r.FormValue("clave"), u.Sal)), []byte(u.Clave)) == 1 {
			mu.Lock()
			delete(fallos, ip(r))
			mu.Unlock()
			abrirSesion(w, r, u.ID)
			return
		}
		v.Error = "El nombre o la contraseña no coinciden."
	}
	mostrar(w, v)
}

func paginaUsuarios(w http.ResponseWriter, r *http.Request, u *usuario) {
	if !u.Admin {
		http.Error(w, "Solo el administrador puede entrar aquí.", http.StatusForbidden)
		return
	}
	v := vista{Modo: "usuarios", Titulo: "Usuarios", Boton: "Guardar", Dirs: direcciones()}
	if r.Method == "POST" {
		if q := r.FormValue("quitar"); q != "" {
			mu.Lock()
			var n []usuario
			for _, x := range usuarios {
				if x.ID != q || x.Admin {
					n = append(n, x)
				}
			}
			if v.Error = guardarUsuarios(n); v.Error == "" && q != u.ID {
				cerrarSesiones(q)
			}
			mu.Unlock()
		} else if _, v.Error = ponerUsuario(r.FormValue("nombre"), r.FormValue("clave"), false); v.Error == "" {
			v.Texto = "Guardado."
		}
	}
	mu.Lock()
	v.Usuarios = append(v.Usuarios, usuarios...)
	mu.Unlock()
	mostrar(w, v)
}

func guardar(w http.ResponseWriter, r *http.Request, _ *usuario) {
	var x doc
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&x) != nil || !rutaOK.MatchString(x.P) {
		http.Error(w, "dato inválido", http.StatusBadRequest)
		return
	}
	var m map[string]any
	if json.Unmarshal(x.D, &m) != nil || m == nil {
		http.Error(w, "dato inválido", http.StatusBadRequest)
		return
	}
	mu.Lock()
	defer mu.Unlock()
	if err := guardarArchivo(filepath.Join(raiz, filepath.FromSlash(x.P)+".json"), x.D); err != nil {
		fmt.Println("  No se pudo guardar:", err)
		http.Error(w, "no se pudo guardar", http.StatusInternalServerError)
		return
	}
	sec++
	x.N = sec
	docs[x.P] = x
	b, _ := json.Marshal(x)
	for c := range oyentes {
		select {
		case c <- b:
		default: // quedó atrasado: se corta y al volver pide todo de nuevo
			delete(oyentes, c)
			close(c)
		}
	}
	responder(w, map[string]int64{"n": sec})
}

func datosAPI(w http.ResponseWriter, _ *http.Request, u *usuario) {
	mu.Lock()
	l := make([]doc, 0, len(docs))
	for _, d := range docs {
		l = append(l, d)
	}
	n := nombres()
	mu.Unlock()
	sort.Slice(l, func(i, j int) bool { return l[i].N < l[j].N })
	responder(w, map[string]any{"docs": l, "nombres": n, "demo": demo, "yo": map[string]any{"id": u.ID, "nombre": u.Nombre, "admin": u.Admin}})
}

func eventos(w http.ResponseWriter, r *http.Request, u *usuario) {
	f, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "", http.StatusInternalServerError)
		return
	}
	c := make(chan []byte, 256)
	mu.Lock()
	oyentes[c] = u.ID
	mu.Unlock()
	defer func() { mu.Lock(); delete(oyentes, c); mu.Unlock() }()
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	fmt.Fprint(w, "retry: 2000\n\n")
	f.Flush()
	t := time.NewTicker(20 * time.Second)
	defer t.Stop()
	for {
		select {
		case b, abierto := <-c:
			if !abierto {
				return
			}
			fmt.Fprintf(w, "data: %s\n\n", b)
		case <-t.C:
			fmt.Fprint(w, ": sigo aquí\n\n")
		case <-r.Context().Done():
			return
		}
		f.Flush()
	}
}

// copiar guarda un .zip por día en "copias" y conserva los últimos 60.
func copiar(carpeta string) error {
	if err := os.MkdirAll(carpeta, 0o700); err != nil {
		return err
	}
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	mu.Lock()
	err := filepath.WalkDir(raiz, func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(p, ".json") {
			return err
		}
		rel, _ := filepath.Rel(raiz, p)
		f, err := z.CreateHeader(&zip.FileHeader{Name: "datos/" + filepath.ToSlash(rel), Method: zip.Deflate, Modified: time.Now()})
		if err != nil {
			return err
		}
		c, err := os.ReadFile(p)
		if err == nil {
			_, err = f.Write(c)
		}
		return err
	})
	mu.Unlock()
	if e := z.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	if err := guardarArchivo(filepath.Join(carpeta, "copia-"+time.Now().Format("2006-01-02")+".zip"), b.Bytes()); err != nil {
		return err
	}
	l, _ := filepath.Glob(filepath.Join(carpeta, "copia-*.zip"))
	sort.Strings(l)
	for len(l) > 60 {
		os.Remove(l[0])
		l = l[1:]
	}
	return nil
}

func pagina() []byte {
	b, err := web.ReadFile("web/index.html")
	if err != nil {
		panic(err)
	}
	s := regexp.MustCompile(`<link href="https://fonts\.googleapis\.com[^>]*>`).ReplaceAllString(string(b), `<link rel="stylesheet" href="/letra.css"><script src="/local.js"></script>`)
	if !strings.Contains(s, "/local.js") {
		panic("la página no tiene el lugar para local.js")
	}
	return []byte(s)
}

func rutas() http.Handler {
	html := pagina()
	m := http.NewServeMux()
	con := func(f func(http.ResponseWriter, *http.Request, *usuario)) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			u := quien(r)
			if u == nil {
				if strings.HasPrefix(r.URL.Path, "/api/") {
					http.Error(w, "sin sesión", http.StatusUnauthorized)
				} else {
					http.Redirect(w, r, "/entrar", http.StatusSeeOther)
				}
				return
			}
			f(w, r, u)
		}
	}
	m.HandleFunc("GET /{$}", con(func(w http.ResponseWriter, _ *http.Request, _ *usuario) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(html)
	}))
	m.HandleFunc("/entrar", entrar)
	m.HandleFunc("GET /salir", func(w http.ResponseWriter, r *http.Request) {
		if c, err := r.Cookie(pase()); err == nil {
			mu.Lock()
			delete(sesiones, huella(c.Value))
			mu.Unlock()
		}
		http.SetCookie(w, &http.Cookie{Name: pase(), Path: "/", MaxAge: -1})
		http.Redirect(w, r, "/entrar", http.StatusSeeOther)
	})
	m.HandleFunc("/usuarios", con(paginaUsuarios))
	m.HandleFunc("GET /api/datos", con(datosAPI))
	m.HandleFunc("GET /api/eventos", con(eventos))
	m.HandleFunc("GET /api/yo", con(func(w http.ResponseWriter, _ *http.Request, u *usuario) { responder(w, u.ID) }))
	m.HandleFunc("GET /api/nombres", con(func(w http.ResponseWriter, _ *http.Request, _ *usuario) {
		mu.Lock()
		n := nombres()
		mu.Unlock()
		responder(w, n)
	}))
	m.HandleFunc("POST /api/guardar", con(guardar))
	m.HandleFunc("GET /salud", func(w http.ResponseWriter, _ *http.Request) { io.WriteString(w, "sistema-gestion") })
	m.HandleFunc("GET /local.js", func(w http.ResponseWriter, _ *http.Request) {
		b, _ := web.ReadFile("web/local.js")
		w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		w.Write(b)
	})
	m.HandleFunc("GET /logo.webp", func(w http.ResponseWriter, _ *http.Request) {
		b, _ := web.ReadFile("web/logo.webp")
		w.Header().Set("Content-Type", "image/webp")
		w.Write(b)
	})
	m.HandleFunc("GET /letra.css", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/css")
		for _, p := range []string{"400", "500", "600", "700"} {
			fmt.Fprintf(w, "@font-face{font-family:\"IBM Plex Sans\";font-weight:%s;font-display:swap;src:url(/letra/%s) format(\"woff2\")}\n", p, p)
		}
	})
	m.HandleFunc("GET /letra/{p}", func(w http.ResponseWriter, r *http.Request) {
		b, err := web.ReadFile("web/ibm-plex-sans-latin-" + r.PathValue("p") + "-normal.woff2")
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "font/woff2")
		w.Header().Set("Cache-Control", "max-age=604800")
		w.Write(b)
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Frame-Options", "DENY")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "same-origin")
		h.Set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'")
		if !strings.HasPrefix(r.URL.Path, "/letra") {
			h.Set("Cache-Control", "no-store")
		}
		if o := r.Header.Get("Origin"); o != "" && r.Method == "POST" {
			if u, err := url.Parse(o); err != nil || u.Host != r.Host {
				http.Error(w, "origen no permitido", http.StatusForbidden)
				return
			}
		}
		if r.Method == "POST" && r.URL.Path != "/api/guardar" {
			r.Body = http.MaxBytesReader(w, r.Body, 1<<14)
		}
		m.ServeHTTP(w, r)
	})
}

func abrir(u string) {
	switch runtime.GOOS {
	case "windows":
		exec.Command("rundll32", "url.dll,FileProtocolHandler", u).Start()
	case "darwin":
		exec.Command("open", u).Start()
	default:
		exec.Command("xdg-open", u).Start()
	}
}
func fin(t string) {
	fmt.Println("\n  " + t + "\n\n  Presiona Enter para cerrar.")
	bufio.NewReader(os.Stdin).ReadString('\n')
	os.Exit(1)
}

func main() {
	carpeta := flag.String("carpeta", "", "dónde guardar los datos (si no se indica, junto al programa)")
	flag.IntVar(&puerto, "puerto", 0, "puerto (8080 si no se indica; 8090 en la demostración)")
	mudo := flag.Bool("sin-navegador", false, "no abrir el navegador")
	flag.Parse()
	fmt.Println("\n  TU ESTILO JUNÍN - SISTEMA DE GESTIÓN")
	base := *carpeta
	if base == "" {
		e, err := os.Executable()
		if err != nil {
			fin("No se pudo ubicar el programa: " + err.Error())
		}
		base = filepath.Dir(e)
		// abierto desde adentro del .zip, Windows lo corre en una carpeta temporal que después borra
		if t, err := filepath.EvalSymlinks(os.TempDir()); err == nil {
			if b, err := filepath.EvalSymlinks(base); err == nil && strings.HasPrefix(strings.ToLower(b), strings.ToLower(t)) {
				fin("Primero extrae el .zip en una carpeta tuya, por ejemplo Documentos, y abre el programa desde ahí.")
			}
		}
	}
	raiz = filepath.Join(base, "datos")
	if _, err := os.Stat(filepath.Join(raiz, "demo.json")); err == nil {
		demo = true
		fmt.Println("  DEMOSTRACIÓN: todos los datos son inventados.")
	}
	if puerto == 0 {
		puerto = 8080
		if demo {
			puerto = 8090
		}
	}
	l, err := net.Listen("tcp", fmt.Sprintf(":%d", puerto))
	if err != nil {
		c := http.Client{Timeout: 2 * time.Second}
		if r, e := c.Get(fmt.Sprintf("http://localhost:%d/salud", puerto)); e == nil {
			b, _ := io.ReadAll(io.LimitReader(r.Body, 100))
			if string(b) == "sistema-gestion" {
				if !*mudo {
					abrir(fmt.Sprintf("http://localhost:%d", puerto))
				}
				fin("El sistema ya estaba abierto. Usa la otra ventana.")
			}
		}
		fin(fmt.Sprintf("Otro programa está usando el puerto %d. Ciérralo y vuelve a intentar.", puerto))
	}
	if err := cargar(); err != nil {
		fin("No se pudieron abrir los datos: " + err.Error())
	}
	go func() {
		for {
			if err := copiar(filepath.Join(base, "copias")); err != nil {
				fmt.Println("  ATENCIÓN: no se pudo hacer la copia de seguridad:", err)
			}
			time.Sleep(4 * time.Hour)
		}
	}()
	fmt.Printf("\n  No cierres esta ventana mientras alguien use el sistema.\n\n  En esta computadora:  http://localhost:%d\n", puerto)
	for _, d := range direcciones() {
		fmt.Println("  En las otras:         " + d)
	}
	fmt.Println("\n  Los datos están en:   " + raiz)
	if !*mudo {
		go func() { time.Sleep(400 * time.Millisecond); abrir(fmt.Sprintf("http://localhost:%d", puerto)) }()
	}
	s := &http.Server{Handler: rutas(), ReadHeaderTimeout: 10 * time.Second}
	fin("El sistema se detuvo: " + s.Serve(l).Error())
}
