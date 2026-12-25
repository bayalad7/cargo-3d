package main

import (
	"net"
	"strings"
	"testing"
)

// TestCheckPortFreeFindsAnotherProgram: el puerto cuenta como ocupado sin
// importar en qué dirección escuche el otro programa. El primer caso es el que
// en macOS dejaba arrancar a los dos servidores.
func TestCheckPortFreeFindsAnotherProgram(t *testing.T) {
	for _, address := range []string{"127.0.0.1:0", "[::1]:0", ":0"} {
		t.Run(address, func(t *testing.T) {
			// El puerto 0 pide al sistema uno que esté libre.
			other, err := net.Listen("tcp", address)
			if err != nil {
				t.Skipf("esta computadora no puede escuchar en %s: %v", address, err)
			}
			_, port, err := net.SplitHostPort(other.Addr().String())
			if err != nil {
				t.Fatal(err)
			}

			if err := checkPortFree(port); err == nil || !strings.Contains(err.Error(), ":"+port) {
				t.Errorf("con otro programa en %s, error = %v; quería uno que nombre el puerto", other.Addr(), err)
			}

			if err := other.Close(); err != nil {
				t.Fatal(err)
			}
			if err := checkPortFree(port); err != nil {
				t.Errorf("con el puerto ya libre: %v", err)
			}
		})
	}
}
