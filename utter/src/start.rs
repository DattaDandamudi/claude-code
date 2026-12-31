//! `utter new`: a folder with a small program or game to begin with, in any language.
use crate::{files, syntax::*};
use std::path::Path;

/// For each language: a greeting, the name of a counter, and a ball in the singular and plural.
const WORDS: &[[&str; 5]] = &[
    ["en", "Hello!", "number", "ball", "balls"],
    ["es", "¡Hola!", "cifra", "pelota", "pelotas"],
    ["fr", "Bonjour !", "nombre", "balle", "balles"],
    ["de", "Hallo!", "Zahl", "Ball", "Bälle"],
    ["pt", "Olá!", "número", "bola", "bolas"],
    ["hi", "नमस्ते!", "संख्या", "गेंद", "गेंदें"],
    ["ja", "こんにちは！", "数", "ボール", "ボール"],
    ["zh", "你好！", "数字", "小球", "小球"],
];
const PROGRAM: &str = r#"Say "@hello".
For each ‹@number› from 1 to 5:
    Say ‹@number› followed by " × " followed by ‹@number› followed by " = " followed by (‹@number› times ‹@number›).
"#;
const GAME: &str = r#"This game is called "@title".
The time of day is 9:30.
The height of the ground is 0.
The color of the ground is (0.25, 0.4, 0.15).
A ‹@ball/@balls› is a kind of thing.
There are 5 ‹@balls›.
A ‹@ball› is at most 1 meter big.
The shape of a ‹@ball› is a ball of radius 0.5.
The color of a ‹@ball› is (0.8, 0.1, 0.05).
At the start, for each ‹@ball›: its position becomes (2 times its number minus 6, 3 plus its number, 0).
Every tick, for each ‹@ball›:
    Its velocity increases by (0, -9.81, 0) per second.
    If the y of its position is less than 0.5 and the y of its velocity is less than 0, its velocity becomes (0, -0.9 times the y of its velocity, 0).
    It moves by its velocity per second.
The camera is at (0, 4, -14) and looks at (0, 3, 0).
After 10 seconds, it must be true that the number of all ‹@balls› is 5.
"#;

pub fn start(name: &str, l: &'static Lang, game: bool) -> Result<String, String> {
    let dir = Path::new(name);
    let title = dir.file_name().and_then(|s| s.to_str()).ok_or("this is not a name for a folder")?;
    if dir.exists() {
        return Err(format!("{name} already exists"));
    }
    let text = text(title, l, game)?;
    let file = dir.join(format!("{title}.utter"));
    std::fs::create_dir_all(dir).and_then(|_| std::fs::write(&file, text)).map_err(|e| format!("{name}: {e}"))?;
    let file = file.display();
    Ok(if game {
        format!("{file}\n\nutter run {file} -- --out picture.png     make a picture\nutter test {file}                          run its checks")
    } else {
        format!("{file}\n\nutter run {file}")
    })
}
/// The starter in one language, written by the translator.
pub fn text(title: &str, l: &'static Lang, game: bool) -> Result<String, String> {
    let w = WORDS.iter().find(|w| w[0] == l.code).unwrap();
    let mut t = if game { GAME } else { PROGRAM }.replace("@title", &title.replace(['"', '@'], ""));
    for (k, v) in [("@hello", w[1]), ("@number", w[2]), ("@balls", w[4]), ("@ball", w[3])] {
        t = t.replace(k, v);
    }
    let en = crate::language("en").unwrap();
    let p = files::load(&["starter".into()], Some(en), &|_| Ok(t.clone())).map_err(|e| crate::program::listed(&e))?;
    p.program.write(l, false)
}
