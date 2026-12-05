# Compiler demonstrations

Options and enum variants make absence and state explicit. Exhaustive matches ensure that each branch has defined behavior.

```rust
enum Description { Preserve, Clear, Set(String) }
fn action(value: Description) -> String {
    match value {
        Description::Preserve => "preserve".to_owned(),
        Description::Clear => "clear".to_owned(),
        Description::Set(value) => value,
    }
}
assert_eq!(action(Description::Set("synthetic".to_owned())), "synthetic");
assert_eq!(action(Description::Preserve), "preserve");
assert_eq!(action(Description::Clear), "clear");
```

```compile_fail
fn length(input: String) -> usize { input.len() }
length(None);
```

```compile_fail
enum State { Active(u32), Inactive }
fn quantity(state: State) -> u32 {
    match state { State::Active(qty) => qty }
}
```

```compile_fail
enum State { Active(u32), Inactive }
let invalid = State::Inactive(1);
```

```compile_fail
struct ItemId(String);
struct JobId(String);
fn lookup(id: ItemId) -> usize { id.0.len() }
lookup(JobId("synthetic".into()));
```

A Result propagates through an explicitly compatible return type. A reference can be shared for reading. A mutable reference grants exclusive access for the duration of the borrow.

```rust
fn quantity(raw: &str) -> Result<u32, std::num::ParseIntError> {
    let value = raw.parse::<u32>()?;
    Ok(value)
}
assert_eq!(quantity("10"), Ok(10));
assert!(quantity("-1").is_err());
```

```compile_fail
fn length(input: &str) -> usize {
    let parsed = input.parse::<usize>()?;
    parsed
}
```

```compile_fail
fn mutate(value: &String) { value.push_str("invalid"); }
```

```compile_fail
let mut state = String::from("synthetic");
let first = &mut state;
let second = &mut state;
first.push('1');
second.push('2');
```
