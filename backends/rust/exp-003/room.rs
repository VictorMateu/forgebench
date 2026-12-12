use std::collections::VecDeque;

const HISTORY_LIMIT: usize = 32;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Actor {
    Alice,
    Bob,
    Outsider,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Position {
    pub x: u8,
    pub y: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Move {
    pub command_id: u32,
    pub expected_seq: u32,
    pub position: Position,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Event {
    pub seq: u32,
    pub command: Move,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Fault {
    Forbidden,
    Invalid,
    CommandConflict,
    StaleSequence,
    SequenceExhausted,
}

#[derive(Debug, PartialEq, Eq)]
pub enum MoveResult {
    Applied(Event),
    Duplicate(Event),
}

#[derive(Debug, PartialEq, Eq)]
pub enum Recovery {
    Snapshot { seq: u32, position: Position },
    Replay { seq: u32, events: Vec<Event> },
}

#[derive(Default)]
pub struct Room {
    seq: u32,
    position: Position,
    history: VecDeque<Event>,
}

impl Room {
    pub fn move_piece(&mut self, actor: Actor, command: Move) -> Result<MoveResult, Fault> {
        if actor != Actor::Alice {
            return Err(Fault::Forbidden);
        }
        if command.command_id == 0 || command.position.x > 7 || command.position.y > 7 {
            return Err(Fault::Invalid);
        }
        if let Some(event) = self
            .history
            .iter()
            .find(|event| event.command.command_id == command.command_id)
        {
            return if event.command == command {
                Ok(MoveResult::Duplicate(*event))
            } else {
                Err(Fault::CommandConflict)
            };
        }
        if command.expected_seq != self.seq {
            return Err(Fault::StaleSequence);
        }

        let seq = self.seq.checked_add(1).ok_or(Fault::SequenceExhausted)?;
        let event = Event { seq, command };
        self.seq = seq;
        self.position = command.position;
        if self.history.len() == HISTORY_LIMIT {
            self.history.pop_front();
        }
        self.history.push_back(event);
        Ok(MoveResult::Applied(event))
    }

    pub fn recover(&self, actor: Actor, after: Option<u32>) -> Result<Recovery, Fault> {
        if actor == Actor::Outsider {
            return Err(Fault::Forbidden);
        }
        if let Some(after) = after {
            if after > self.seq {
                return Err(Fault::Invalid);
            }
            if self
                .history
                .front()
                .is_none_or(|first| after >= first.seq - 1)
            {
                let events = self
                    .history
                    .iter()
                    .copied()
                    .filter(|event| event.seq > after)
                    .collect();
                return Ok(Recovery::Replay {
                    seq: self.seq,
                    events,
                });
            }
        }
        Ok(Recovery::Snapshot {
            seq: self.seq,
            position: self.position,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn movement(command_id: u32, expected_seq: u32) -> Move {
        Move {
            command_id,
            expected_seq,
            position: Position { x: 1, y: 2 },
        }
    }

    #[test]
    fn commits_once_and_rejects_stale_or_conflicting_commands() {
        let mut room = Room::default();
        let command = movement(100, 0);
        let event = Event { seq: 1, command };
        assert_eq!(
            room.move_piece(Actor::Alice, command),
            Ok(MoveResult::Applied(event))
        );
        assert_eq!(
            room.move_piece(Actor::Alice, command),
            Ok(MoveResult::Duplicate(event))
        );
        let conflict = Move {
            position: Position { x: 2, y: 2 },
            ..command
        };
        assert_eq!(
            room.move_piece(Actor::Alice, conflict),
            Err(Fault::CommandConflict)
        );
        assert_eq!(
            room.move_piece(Actor::Alice, movement(101, 0)),
            Err(Fault::StaleSequence)
        );
        assert_eq!(
            room.recover(Actor::Bob, Some(1)),
            Ok(Recovery::Replay {
                seq: 1,
                events: vec![]
            })
        );
    }

    #[test]
    fn rejects_unauthorized_reads_and_writes() {
        let mut room = Room::default();
        assert_eq!(
            room.move_piece(Actor::Bob, movement(1, 0)),
            Err(Fault::Forbidden)
        );
        assert_eq!(
            room.move_piece(Actor::Outsider, movement(1, 0)),
            Err(Fault::Forbidden)
        );
        assert_eq!(room.recover(Actor::Outsider, None), Err(Fault::Forbidden));
        assert_eq!(
            room.recover(Actor::Outsider, Some(1)),
            Err(Fault::Forbidden)
        );
    }

    #[test]
    fn replays_only_missing_events_in_order() {
        let mut room = Room::default();
        for seq in 1..=4 {
            assert!(matches!(
                room.move_piece(Actor::Alice, movement(seq, seq - 1)),
                Ok(MoveResult::Applied(_))
            ));
        }
        let expected = (2..=4)
            .map(|seq| Event {
                seq,
                command: movement(seq, seq - 1),
            })
            .collect();
        assert_eq!(
            room.recover(Actor::Bob, Some(1)),
            Ok(Recovery::Replay {
                seq: 4,
                events: expected
            })
        );
        assert_eq!(room.recover(Actor::Bob, Some(5)), Err(Fault::Invalid));
    }

    #[test]
    fn uses_a_snapshot_after_history_expiry() {
        let mut room = Room::default();
        for seq in 1..=33 {
            assert!(
                room.move_piece(Actor::Alice, movement(seq, seq - 1))
                    .is_ok()
            );
        }
        assert_eq!(
            room.recover(Actor::Bob, Some(0)),
            Ok(Recovery::Snapshot {
                seq: 33,
                position: Position { x: 1, y: 2 }
            })
        );
        let expected = (2..=33)
            .map(|seq| Event {
                seq,
                command: movement(seq, seq - 1),
            })
            .collect();
        assert_eq!(
            room.recover(Actor::Bob, Some(1)),
            Ok(Recovery::Replay {
                seq: 33,
                events: expected
            })
        );
        assert_eq!(
            room.move_piece(Actor::Alice, movement(1, 0)),
            Err(Fault::StaleSequence)
        );
    }

    #[test]
    fn invalid_commands_leave_the_initial_state_unchanged() {
        let mut room = Room::default();
        let invalid = Move {
            position: Position { x: 8, y: 0 },
            ..movement(1, 0)
        };
        assert_eq!(room.move_piece(Actor::Alice, invalid), Err(Fault::Invalid));
        assert_eq!(
            room.move_piece(Actor::Alice, movement(0, 0)),
            Err(Fault::Invalid)
        );
        assert_eq!(
            room.recover(Actor::Bob, None),
            Ok(Recovery::Snapshot {
                seq: 0,
                position: Position::default()
            })
        );
    }
}
