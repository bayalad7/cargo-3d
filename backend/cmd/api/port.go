package main

import (
	"fmt"  // armar el mensaje de error
	"net"  // conexiones de red
	"time" // cuánto esperar una respuesta
)

// checkPortFree revisa que ningún otro programa de esta computadora atienda ya
// ese puerto. Regresa un error que dice qué hacer si lo encuentra.
//
// # Por qué así
//
// Abrir el puerto no basta para saberlo. Este servidor escucha en todas las
// direcciones (":8090"), y en macOS eso funciona aunque otro programa ya use
// 127.0.0.1:8090. Los dos quedan encendidos, sin ningún error, y cada petición
// llega a uno o a otro según la dirección.
//
// Por eso, antes de abrirlo, intentamos CONECTARNOS: si alguien contesta, está
// ocupado. Se prueban las dos direcciones a las que puede llevar "localhost", la
// de IPv4 y la de IPv6.
func checkPortFree(port string) error {
	for _, host := range []string{"127.0.0.1", "::1"} {
		// JoinHostPort pone los corchetes que pide IPv6: "[::1]:8090".
		address := net.JoinHostPort(host, port)
		// Dentro de la misma computadora la respuesta es inmediata: el límite solo
		// cuenta si algo, como un firewall, no contesta.
		conn, err := net.DialTimeout("tcp", address, 300*time.Millisecond)
		if err != nil {
			continue // nadie contestó: libre
		}
		// Solo queríamos saber si había alguien. Un error al cerrar no cambia la
		// respuesta, por eso se ignora.
		_ = conn.Close()
		return fmt.Errorf("otro programa ya atiende %s: ciérralo o usa otro puerto (API_PORT en .env, o PORT si corres la API con go run)", address)
	}
	return nil
}
