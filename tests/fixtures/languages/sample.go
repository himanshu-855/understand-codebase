package main

import "fmt"

type Greeter struct{}

func (g Greeter) Say() {
	fmt.Println("hi")
}

type Notifier struct{}

func (n *Notifier) Say() {
	fmt.Println("notify")
}

func run() {
	fmt.Println("world")
}
