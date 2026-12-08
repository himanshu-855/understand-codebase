class Greeter:
    def say_hello(self, name: str) -> str:
        return format_name(name)


def format_name(name: str) -> str:
    return f"Hello, {name}!"
