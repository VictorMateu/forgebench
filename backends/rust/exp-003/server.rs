mod room;
mod tls;

use axum::{
    Router,
    extract::{
        OriginalUri, State,
        ws::{Message, WebSocket, WebSocketUpgrade},
    },
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
};
use room::{Actor, Event, Fault, Move, MoveResult, Position, Recovery, Room};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    env,
    error::Error,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::sync::{Semaphore, mpsc};

const FRAME_LIMIT: usize = 1024;
const QUEUE_LIMIT: usize = 64;
const RATE_LIMIT: usize = 512;

#[derive(Clone)]
struct App {
    hub: Arc<Mutex<Hub>>,
    sessions: Arc<HashMap<String, Actor>>,
    connections: Arc<Semaphore>,
}

#[derive(Default)]
struct Hub {
    room: Room,
    next_id: u64,
    clients: HashMap<u64, Client>,
}

struct Client {
    out: mpsc::Sender<String>,
    joined: bool,
}

impl Hub {
    fn send(&mut self, id: u64, message: String) -> bool {
        if self
            .clients
            .get(&id)
            .is_some_and(|client| client.out.try_send(message).is_ok())
        {
            return true;
        }
        self.clients.remove(&id);
        false
    }

    fn handle(&mut self, id: u64, actor: Actor, raw: Option<Value>) {
        if !self.clients.contains_key(&id) {
            return;
        }
        let result = raw.as_ref().and_then(|value| {
            if value.get("v")?.as_f64()? != 1.0 {
                return None;
            }
            match value.get("type")?.as_str()? {
                "join" => {
                    let after = match value.get("after") {
                        None | Some(Value::Null) => None,
                        Some(cursor) => Some(uint(cursor, u32::MAX)?),
                    };
                    let snapshot = self.room.recover(actor, after).map(recovery_frame);
                    if let Ok(frame) = snapshot {
                        if self.send(id, frame)
                            && let Some(client) = self.clients.get_mut(&id)
                        {
                            client.joined = true;
                        }
                    } else if let Err(fault) = snapshot {
                        self.send(id, error_frame(fault));
                    }
                }
                "move" => {
                    let command_id = uint(value.get("commandId")?, u32::MAX)?;
                    if command_id == 0 {
                        return None;
                    }
                    let position = value.get("position")?;
                    let command = Move {
                        command_id,
                        expected_seq: uint(value.get("expectedSeq")?, u32::MAX)?,
                        position: Position {
                            x: uint(position.get("x")?, 7)? as u8,
                            y: uint(position.get("y")?, 7)? as u8,
                        },
                    };
                    self.move_piece(id, actor, command);
                }
                _ => return None,
            }
            Some(())
        });
        if result.is_none() {
            self.send(id, error_frame(Fault::Invalid));
        }
    }

    fn move_piece(&mut self, id: u64, actor: Actor, command: Move) {
        if !self.clients.get(&id).is_some_and(|client| client.joined) {
            self.send(id, error_frame(Fault::Forbidden));
            return;
        }
        match self.room.move_piece(actor, command) {
            Ok(MoveResult::Applied(event)) => {
                self.send(id, ack(event.seq, false));
                let broadcast =
                    json!({"v":1,"type":"event","event":event_value(event)}).to_string();
                self.clients.retain(|_, client| {
                    !client.joined || client.out.try_send(broadcast.clone()).is_ok()
                });
            }
            Ok(MoveResult::Duplicate(event)) => {
                self.send(id, ack(event.seq, true));
            }
            Err(fault) => {
                self.send(id, error_frame(fault));
            }
        }
    }
}

fn uint(value: &Value, max: u32) -> Option<u32> {
    let n = value.as_f64()?;
    (n >= 0.0 && n <= f64::from(max) && n.fract() == 0.0).then_some(n as u32)
}

fn event_value(event: Event) -> Value {
    let Move {
        command_id,
        expected_seq,
        position,
    } = event.command;
    json!({"seq":event.seq,"command":{"commandId":command_id,"expectedSeq":expected_seq,"position":{"x":position.x,"y":position.y}}})
}

fn recovery_frame(recovery: Recovery) -> String {
    match recovery {
        Recovery::Snapshot { seq, position } => json!({"v":1,"type":"snapshot","seq":seq,"position":{"x":position.x,"y":position.y}}),
        Recovery::Replay { seq, events } => json!({"v":1,"type":"replay","seq":seq,"events":events.into_iter().map(event_value).collect::<Vec<_>>()}),
    }.to_string()
}

fn ack(seq: u32, duplicate: bool) -> String {
    json!({"v":1,"type":"ack","seq":seq,"duplicate":duplicate}).to_string()
}

fn error_frame(fault: Fault) -> String {
    let code = match fault {
        Fault::Forbidden => "forbidden",
        Fault::Invalid => "invalid",
        Fault::CommandConflict => "command_conflict",
        Fault::StaleSequence => "stale_sequence",
        Fault::SequenceExhausted => "sequence_exhausted",
    };
    json!({"v":1,"type":"error","code":code}).to_string()
}

async fn upgrade(
    State(app): State<App>,
    OriginalUri(uri): OriginalUri,
    headers: HeaderMap,
    ws: WebSocketUpgrade,
) -> Response {
    if uri
        .path_and_query()
        .is_none_or(|path| path.as_str() != "/room")
    {
        return StatusCode::NOT_FOUND.into_response();
    }
    if headers.get_all("origin").iter().count() > 1 {
        return StatusCode::FORBIDDEN.into_response();
    }
    if headers
        .get("origin")
        .is_some_and(|origin| origin != "https://forgebench.test")
    {
        return StatusCode::FORBIDDEN.into_response();
    }
    if headers.get_all("authorization").iter().count() != 1 {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    let actor = headers
        .get("authorization")
        .and_then(|value| value.to_str().ok())
        .and_then(|key| app.sessions.get(key))
        .copied();
    let Some(actor) = actor else {
        return StatusCode::UNAUTHORIZED.into_response();
    };
    let Ok(permit) = app.connections.try_acquire_owned() else {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    };
    ws.max_message_size(FRAME_LIMIT)
        .max_frame_size(FRAME_LIMIT)
        .on_upgrade(move |socket| async move {
            let _permit = permit;
            serve_socket(socket, app.hub, actor).await;
        })
}

async fn next_outbound(queue: &mut mpsc::Receiver<String>) -> Option<String> {
    let message = queue.recv().await?;
    (!queue.is_closed()).then_some(message)
}

async fn serve_socket(mut socket: WebSocket, hub: Arc<Mutex<Hub>>, actor: Actor) {
    let (out, mut queue) = mpsc::channel(QUEUE_LIMIT);
    let id = {
        let Ok(mut hub) = hub.lock() else {
            return;
        };
        let Some(id) = hub.next_id.checked_add(1) else {
            return;
        };
        hub.next_id = id;
        hub.clients.insert(id, Client { out, joined: false });
        id
    };
    let mut window = Instant::now();
    let mut received = 0;
    loop {
        tokio::select! {
            outbound = next_outbound(&mut queue) => {
                let Some(outbound) = outbound else { break; };
                if !matches!(tokio::time::timeout(Duration::from_secs(3), socket.send(Message::Text(outbound.into()))).await, Ok(Ok(()))) {
                    break;
                }
            },
            incoming = socket.recv() => {
                let input = match incoming {
                    Some(Ok(Message::Text(raw))) => serde_json::from_str(&raw).ok(),
                    Some(Ok(Message::Binary(_))) => None,
                    Some(Ok(Message::Ping(_) | Message::Pong(_))) => continue,
                    _ => break,
                };
                if window.elapsed() >= Duration::from_secs(1) {
                    window = Instant::now();
                    received = 0;
                }
                received += 1;
                if received > RATE_LIMIT { break; }
                let Ok(mut hub) = hub.lock() else { break; };
                hub.handle(id, actor, input);
            },
        }
    }
    if let Ok(mut hub) = hub.lock() {
        hub.clients.remove(&id);
    }
}

fn sessions() -> Result<HashMap<String, Actor>, Box<dyn Error>> {
    let mut map = HashMap::new();
    for (name, actor) in [
        ("ALICE", Actor::Alice),
        ("BOB", Actor::Bob),
        ("OUTSIDER", Actor::Outsider),
    ] {
        let value = env::var(format!("EXP003_{name}_TOKEN"))?;
        if value.len() != 48
            || !value
                .bytes()
                .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
            || map.insert(format!("Bearer {value}"), actor).is_some()
        {
            return Err("provide three distinct synthetic session tokens".into());
        }
    }
    Ok(map)
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let app = App {
        hub: Arc::default(),
        sessions: Arc::new(sessions()?),
        connections: Arc::new(Semaphore::new(32)),
    };
    let listener = tls::listen(env::var("EXP003_TLS_CERT")?, env::var("EXP003_TLS_KEY")?).await?;
    use axum::serve::Listener;
    println!("READY {}", listener.local_addr()?.port());
    axum::serve(
        listener,
        Router::new().route("/room", get(upgrade)).with_state(app),
    )
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn subscribe(hub: &mut Hub, id: u64) -> mpsc::Receiver<String> {
        let (out, queue) = mpsc::channel(QUEUE_LIMIT);
        hub.clients.insert(id, Client { out, joined: true });
        queue
    }

    #[tokio::test]
    async fn overflow_discards_backlog_without_interrupting_other_subscribers() {
        let mut hub = Hub::default();
        let mut slow = subscribe(&mut hub, 1);
        let mut writer = subscribe(&mut hub, 2);
        for _ in 0..64 {
            assert!(hub.send(1, String::from("pending")));
        }
        assert_eq!(slow.capacity(), 0);
        let command = Move {
            command_id: 1,
            expected_seq: 0,
            position: Position { x: 2, y: 3 },
        };
        hub.move_piece(2, Actor::Alice, command);
        assert!(!hub.clients.contains_key(&1));
        assert!(slow.is_closed());
        assert_eq!(next_outbound(&mut slow).await, None);
        assert_eq!(writer.try_recv().unwrap(), ack(1, false));
        let event = writer.try_recv().unwrap();
        let mut resumed = subscribe(&mut hub, 3);
        hub.handle(3, Actor::Bob, Some(json!({"v":1,"type":"join","after":0})));
        let replay: Value = serde_json::from_str(&resumed.try_recv().unwrap()).unwrap();
        let live: Value = serde_json::from_str(&event).unwrap();
        assert_eq!(replay["type"], "replay");
        assert_eq!(replay["events"], json!([live["event"]]));
    }
}
