export class Greeter {
  sayHello(name: string): string {
    return greet(name);
  }
}

export function greet(name: string): string {
  return `Hello, ${name}!`;
}
