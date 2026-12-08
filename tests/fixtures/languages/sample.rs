use std::fmt;

struct Greeter {}

impl Greeter {
    fn say(&self) {
        helper();
    }
}

fn run() {
    helper();
}
