mod persistence;

use sea_orm::{ConnectOptions, Database, DatabaseConnection};
use serde::Serialize;
use std::{
    env,
    error::Error,
    fs,
    process::{Command, ExitCode},
    time::{Duration, Instant},
};
use tokio::task::JoinSet;

type Failure = Box<dyn Error + Send + Sync>;

enum Operation {
    Lookup(i32),
    Page {
        group: i32,
        after: i32,
        limit: u64,
    },
    Bench {
        workload: Workload,
        workers: u32,
        count: u32,
        pool_size: u32,
    },
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
enum Workload {
    Lookup,
    Page,
}

fn integer(input: &str, min: u32, max: u32) -> Result<u32, Failure> {
    let canonical = input == "0"
        || (!input.starts_with('0') && input.bytes().all(|byte| byte.is_ascii_digit()));
    let value = input.parse::<u32>()?;
    if !canonical || !(min..=max).contains(&value) {
        return Err("invalid integer argument".into());
    }
    Ok(value)
}

fn parse(args: &[String]) -> Result<Operation, Failure> {
    let max_id = i32::MAX as u32;
    match args {
        [cmd, id] if cmd == "lookup" => Ok(Operation::Lookup(integer(id, 1, max_id)? as i32)),
        [cmd, group, after, limit] if cmd == "page" => Ok(Operation::Page {
            group: integer(group, 1, 100)? as i32,
            after: integer(after, 0, max_id)? as i32,
            limit: integer(limit, 1, 50)?.into(),
        }),
        [cmd, workload, workers, count, pool @ ..] if cmd == "bench" && pool.len() <= 1 => {
            let workload = match workload.as_str() {
                "lookup" => Workload::Lookup,
                "page" => Workload::Page,
                _ => return Err("invalid workload".into()),
            };
            Ok(Operation::Bench {
                workload,
                workers: integer(workers, 1, 64)?,
                count: integer(count, 1, 10_000)?,
                pool_size: integer(pool.first().unwrap_or(workers), 1, 16)?,
            })
        }
        _ => Err("invalid command".into()),
    }
}

fn cpu_ticks() -> Option<u64> {
    let stat = fs::read_to_string("/proc/self/stat").ok()?;
    let fields = stat
        .rsplit_once(')')?
        .1
        .split_whitespace()
        .collect::<Vec<_>>();
    Some(fields.get(11)?.parse::<u64>().ok()? + fields.get(12)?.parse::<u64>().ok()?)
}

async fn sweep(
    db: &DatabaseConnection,
    workload: Workload,
    workers: u32,
    count: u32,
    record_latency: bool,
) -> Result<(Vec<f64>, usize), Failure> {
    let mut tasks = JoinSet::new();
    for worker in 0..workers {
        let db = db.clone();
        tasks.spawn(async move {
            let mut samples = Vec::new();
            let mut row_count = 0;
            for item in 0..count {
                let index = item * workers + worker;
                let start = record_latency.then(Instant::now);
                let rows = match workload {
                    Workload::Lookup => {
                        persistence::lookup(&db, 1 + ((u64::from(index) * 7919) % 100_000) as i32)
                            .await?
                    }
                    Workload::Page => {
                        persistence::page(
                            &db,
                            1 + (index % 100) as i32,
                            (index % 90_001) as i32,
                            10,
                        )
                        .await?
                    }
                };
                if let Some(start) = start {
                    samples.push(start.elapsed().as_secs_f64() * 1000.0);
                }
                row_count += rows.len();
            }
            Ok::<_, sea_orm::DbErr>((samples, row_count))
        });
    }

    let mut samples = Vec::new();
    let mut rows = 0;
    while let Some(task) = tasks.join_next().await {
        let (worker_samples, worker_rows) = task??;
        samples.extend(worker_samples);
        rows += worker_rows;
    }
    Ok((samples, rows))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Metrics {
    workload: Workload,
    workers: u32,
    requests: usize,
    rows: usize,
    elapsed_ms: f64,
    p50_ms: f64,
    p95_ms: f64,
    p99_ms: f64,
    cpu_seconds: Option<f64>,
}

async fn measure(
    db: &DatabaseConnection,
    workload: Workload,
    workers: u32,
    count: u32,
) -> Result<Metrics, Failure> {
    let hz = Command::new("getconf")
        .arg("CLK_TCK")
        .output()
        .ok()
        .and_then(|output| String::from_utf8(output.stdout).ok())
        .and_then(|value| value.trim().parse::<f64>().ok())
        .filter(|value| *value > 0.0);
    sweep(db, workload, workers, 100, false).await?;
    let cpu_start = cpu_ticks();
    let started = Instant::now();
    let (mut samples, rows) = sweep(db, workload, workers, count, true).await?;
    let elapsed_ms = started.elapsed().as_secs_f64() * 1000.0;
    let cpu_seconds = cpu_ticks()
        .zip(cpu_start)
        .zip(hz)
        .map(|((end, start), hz)| (end - start) as f64 / hz);

    samples.sort_by(f64::total_cmp);
    let percentile = |percentage: usize| samples[(samples.len() * percentage).div_ceil(100) - 1];
    Ok(Metrics {
        workload,
        workers,
        requests: samples.len(),
        rows,
        elapsed_ms,
        p50_ms: percentile(50),
        p95_ms: percentile(95),
        p99_ms: percentile(99),
        cpu_seconds,
    })
}

async fn run() -> Result<(), Failure> {
    let operation = parse(&env::args().skip(1).collect::<Vec<_>>())?;
    let pool_size = match operation {
        Operation::Bench { pool_size, .. } => pool_size,
        _ => 1,
    };
    let mut options = ConnectOptions::new(env::var("EXP002_DATABASE_URL")?);
    options
        .max_connections(pool_size)
        .min_connections(0)
        .connect_timeout(Duration::from_secs(3))
        .acquire_timeout(Duration::from_secs(3))
        .sqlx_logging(false);
    let db = Database::connect(options).await?;
    let output = match operation {
        Operation::Lookup(id) => serde_json::to_string(&persistence::lookup(&db, id).await?)?,
        Operation::Page {
            group,
            after,
            limit,
        } => serde_json::to_string(&persistence::page(&db, group, after, limit).await?)?,
        Operation::Bench {
            workload,
            workers,
            count,
            ..
        } => serde_json::to_string(&measure(&db, workload, workers, count).await?)?,
    };
    println!("{output}");
    Ok(())
}

#[tokio::main]
async fn main() -> ExitCode {
    if run().await.is_ok() {
        ExitCode::SUCCESS
    } else {
        eprintln!("EXP-002 command failed. Check the arguments and database configuration.");
        ExitCode::FAILURE
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_more_workers_than_connections_with_an_explicit_pool() {
        let args = ["bench", "page", "64", "10000", "16"].map(String::from);
        assert!(matches!(
            parse(&args),
            Ok(Operation::Bench {
                workload: Workload::Page,
                workers: 64,
                count: 10000,
                pool_size: 16,
            })
        ));
    }

    #[test]
    fn rejects_invalid_pool_and_worker_counts() {
        for (workers, pool) in [("65", "16"), ("0", "1"), ("1", "17"), ("1", "0")] {
            let args = ["bench", "lookup", workers, "1", pool].map(String::from);
            assert!(parse(&args).is_err());
        }
    }
}
