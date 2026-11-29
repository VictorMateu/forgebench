mod domain;
mod error;
mod http;
mod store;

use std::{
    env,
    error::Error,
    io,
    net::{IpAddr, SocketAddr},
};

async fn stop() {
    let interrupt = tokio::signal::ctrl_c();
    #[cfg(unix)]
    if let Ok(mut terminate) =
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
    {
        tokio::select! {
            _ = interrupt => {},
            _ = terminate.recv() => {},
        }
        return;
    }
    let _ = interrupt.await;
}

fn address() -> Result<SocketAddr, Box<dyn Error>> {
    let host = env::var("HOST")
        .unwrap_or_else(|_| "127.0.0.1".to_owned())
        .parse::<IpAddr>()?;
    let raw_port = env::var("PORT").unwrap_or_else(|_| "3000".to_owned());
    if raw_port.is_empty() || raw_port.len() > 5 || !raw_port.bytes().all(|b| b.is_ascii_digit()) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "PORT must be between 0 and 65535",
        )
        .into());
    }
    Ok(SocketAddr::new(host, raw_port.parse()?))
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let app = http::app(store::ItemStore::seeded()?);
    let listener = tokio::net::TcpListener::bind(address()?).await?;
    println!("READY http://{}", listener.local_addr()?);
    axum::serve(listener, app)
        .with_graceful_shutdown(stop())
        .await?;
    Ok(())
}
