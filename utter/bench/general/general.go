// The same six programs in plain Go.
package main

import (
	"fmt"
	"math"
	"os"
	"strconv"
)

type V struct{ x, y, z float64 }

func sub(a, b V) V         { return V{a.x - b.x, a.y - b.y, a.z - b.z} }
func add(a, b V) V         { return V{a.x + b.x, a.y + b.y, a.z + b.z} }
func mul(a V, k float64) V { return V{a.x * k, a.y * k, a.z * k} }
func dot(a, b V) float64   { return a.x*b.x + a.y*b.y + a.z*b.z }
func fib(n float64) float64 {
	if n < 2 {
		return n
	}
	return fib(n-1) + fib(n-2)
}
func nbody() {
	mass := 4 * math.Pi * math.Pi
	p := []V{{0, 0, 0}, {4.84143144246472090, -1.16032004402742839, -0.103622044471123109}, {8.34336671824457987, 4.12479856412430479, -0.403523417114321381}, {12.8943695621391310, -15.1111514016986312, -0.223307578892655734}, {15.3796971148509165, -25.9193146099879641, 0.179258772950371181}}
	v := []V{{0, 0, 0}, {0.606326392995832, 2.81198684491626, -0.0252183616598876}, {-1.01077434617879, 1.82566237123041, 0.00841576137658415}, {1.08279100644154, 0.868713018169608, -0.0108326374013636}, {0.979090732243898, 0.594698998647676, -0.0347559555040781}}
	m := []float64{mass, 0.0376936749906259, 0.0112863261319688, 0.00172372405705971, 0.00203368686992463}
	for s := 0; s < 2000000; s++ {
		for i := range m {
			for j := i + 1; j < len(m); j++ {
				d := sub(p[i], p[j])
				r := dot(d, d)
				k := 0.01 / (r * math.Sqrt(r))
				v[i] = sub(v[i], mul(d, m[j]*k))
				v[j] = add(v[j], mul(d, m[i]*k))
			}
		}
		for i := range m {
			p[i] = add(p[i], mul(v[i], 0.01))
		}
	}
	e := 0.0
	for i := range m {
		e += 0.5 * m[i] * dot(v[i], v[i])
		for j := i + 1; j < len(m); j++ {
			d := sub(p[i], p[j])
			e -= m[i] * m[j] / math.Sqrt(dot(d, d))
		}
	}
	fmt.Printf("%.9f\n", e)
}
func sieve() {
	limit, count := 20000000, 0
	crossed := make([]float64, limit+1)
	for n := 2; n <= limit; n++ {
		if crossed[n] == 0 {
			count++
			for k := n * n; k <= limit; k += n {
				crossed[k] = 1
			}
		}
	}
	fmt.Println(count)
}
func matrix() {
	size := 500
	a, b := [][]float64{}, [][]float64{}
	for i := 1; i <= size; i++ {
		row, other := []float64{}, []float64{}
		for j := 1; j <= size; j++ {
			row = append(row, float64(i*j%7))
			other = append(other, float64((i+j)%5))
		}
		a, b = append(a, row), append(b, other)
	}
	trace := 0.0
	for i := 0; i < size; i++ {
		line := make([]float64, size)
		for k := 0; k < size; k++ {
			f := a[i][k]
			for j := 0; j < size; j++ {
				line[j] += f * b[k][j]
			}
		}
		trace += line[i]
	}
	fmt.Println(int(trace))
}
func words() {
	counts := map[string]float64{}
	n := 1
	for i := 0; i < 5000000; i++ {
		n = n * 16807 % 2147483647
		counts["w"+strconv.Itoa(n%200000)]++
	}
	most := 0.0
	for _, c := range counts {
		most = math.Max(most, c)
	}
	fmt.Println(len(counts))
	fmt.Println(int(most))
}
func mandel() {
	size, inside := 1000, 0
	for row := 0; row < size; row++ {
		for column := 0; column < size; column++ {
			cx, cy := float64(column)*3/float64(size)-2, float64(row)*3/float64(size)-1.5
			x, y, rounds := 0.0, 0.0, 0
			for rounds < 200 && x*x+y*y <= 4 {
				x, y = x*x-y*y+cx, 2*x*y+cy
				rounds++
			}
			if rounds == 200 {
				inside++
			}
		}
	}
	fmt.Println(inside)
}
func main() {
	switch os.Args[1] {
	case "nbody":
		nbody()
	case "sieve":
		sieve()
	case "matrix":
		matrix()
	case "words":
		words()
	case "mandel":
		mandel()
	default:
		fmt.Println(int(fib(40)))
	}
}
