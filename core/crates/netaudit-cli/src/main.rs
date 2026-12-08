use checks::evaluate_snapshot;
use clap::{Parser, Subcommand};
use net_scan::{run_lan_scan, LanScanConfig, DEFAULT_PORTS};
use netaudit_common::{validate_routeros_commands, AuditSnapshot, Envelope};
use perf_test::{run_perf_test, PerfConfig};
use ros_client::{apply_commands_safely, collect_mikrotik_snapshot, RosConnectionConfig, RosTransport};
use std::fs;
use std::path::PathBuf;
use std::time::Instant;
use wifi_scan::run_wifi_scan;

#[derive(Parser)]
#[command(name = "netaudit-core", about = "Core de auditoria de rede LAN/Wi-Fi/MikroTik")]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    LanScan {
        #[arg(long, required = true)]
        scope: Vec<String>,
        #[arg(long, value_delimiter = ',')]
        ports: Option<Vec<u16>>,
        #[arg(long, default_value_t = 100)]
        rate_limit: u64,
        #[arg(long, default_value_t = 350)]
        timeout_ms: u64,
        #[arg(long, default_value_t = false)]
        mock: bool,
        #[arg(long, default_value = "default")]
        mock_profile: String,
    },
    WifiScan {
        #[arg(long, default_value_t = false)]
        mock: bool,
        #[arg(long, default_value = "default")]
        mock_profile: String,
    },
    MikrotikCollect {
        #[arg(long)]
        host: String,
        #[arg(long, required = true)]
        scope: Vec<String>,
        #[arg(long, default_value_t = 8729)]
        port: u16,
        #[arg(long, default_value = "api-tls")]
        transport: String,
        #[arg(long, default_value_t = false)]
        mock: bool,
        #[arg(long, default_value = "default")]
        mock_profile: String,
    },
    PerfTest {
        #[arg(long)]
        gateway: String,
        #[arg(long, required = true)]
        scope: Vec<String>,
        #[arg(long, default_value = "1.1.1.1")]
        internet_target: String,
        #[arg(long)]
        dns: Option<String>,
        #[arg(long, default_value_t = false)]
        mock: bool,
        #[arg(long, default_value = "default")]
        mock_profile: String,
    },
    EvaluateRules {
        #[arg(long)]
        rules_dir: PathBuf,
        #[arg(long)]
        input: PathBuf,
    },
    ValidateCommands {
        #[arg(long)]
        commands_file: PathBuf,
    },
    ApplyRemediation {
        #[arg(long)]
        host: String,
        #[arg(long, required = true)]
        scope: Vec<String>,
        #[arg(long, default_value_t = 8729)]
        port: u16,
        #[arg(long, default_value = "api-tls")]
        transport: String,
        #[arg(long)]
        commands_file: PathBuf,
        #[arg(long, default_value_t = false)]
        allow_write: bool,
        #[arg(long, default_value_t = false)]
        confirmed: bool,
        #[arg(long, default_value_t = false)]
        mock: bool,
    },
}

fn parse_transport(s: &str) -> RosTransport {
    match s.to_ascii_lowercase().as_str() {
        "api" | "plain" => RosTransport::ApiPlain,
        "ssh" => RosTransport::Ssh,
        _ => RosTransport::ApiTls,
    }
}

fn print_json<T: serde::Serialize>(env: Envelope<T>) {
    println!("{}", serde_json::to_string_pretty(&env).unwrap_or_default());
}

#[tokio::main]
async fn main() {
    let cli = Cli::parse();
    let started = Instant::now();

    match cli.command {
        Commands::LanScan {
            scope,
            ports,
            rate_limit,
            timeout_ms,
            mock,
            mock_profile,
        } => {
            let cfg = LanScanConfig {
                scope,
                ports: ports.unwrap_or_else(|| DEFAULT_PORTS.to_vec()),
                rate_limit_per_sec: rate_limit,
                timeout_ms,
                max_hosts: 64,
                mock,
                mock_profile,
            };
            match run_lan_scan(&cfg).await {
                Ok(data) => print_json(Envelope::success(data, started)),
                Err(e) => {
                    print_json(Envelope::<()>::failure(e.to_string(), started));
                    std::process::exit(1);
                }
            }
        }
        Commands::WifiScan { mock, mock_profile } => match run_wifi_scan(mock, &mock_profile).await {
            Ok(data) => print_json(Envelope::success(data, started)),
            Err(e) => {
                print_json(Envelope::<()>::failure(e.to_string(), started));
                std::process::exit(1);
            }
        },
        Commands::MikrotikCollect {
            host,
            scope,
            port,
            transport,
            mock,
            mock_profile,
        } => {
            let cfg = RosConnectionConfig {
                host,
                port,
                transport: parse_transport(&transport),
                scope,
                timeout_ms: 4000,
                mock,
                mock_profile,
                read_only: true,
            };
            match collect_mikrotik_snapshot(&cfg).await {
                Ok(data) => print_json(Envelope::success(data, started)),
                Err(e) => {
                    print_json(Envelope::<()>::failure(e.to_string(), started));
                    std::process::exit(1);
                }
            }
        }
        Commands::PerfTest {
            gateway,
            scope,
            internet_target,
            dns,
            mock,
            mock_profile,
        } => {
            let cfg = PerfConfig {
                dns_server: dns.unwrap_or_else(|| gateway.clone()),
                gateway_ip: gateway,
                internet_target,
                scope,
                mock,
                mock_profile,
            };
            match run_perf_test(&cfg).await {
                Ok(data) => print_json(Envelope::success(data, started)),
                Err(e) => {
                    print_json(Envelope::<()>::failure(e.to_string(), started));
                    std::process::exit(1);
                }
            }
        }
        Commands::EvaluateRules { rules_dir, input } => {
            let raw = match fs::read_to_string(&input) {
                Ok(r) => r,
                Err(e) => {
                    print_json(Envelope::<()>::failure(e.to_string(), started));
                    std::process::exit(1);
                }
            };
            let snapshot: AuditSnapshot = match serde_json::from_str(&raw) {
                Ok(s) => s,
                Err(e) => {
                    print_json(Envelope::<()>::failure(e.to_string(), started));
                    std::process::exit(1);
                }
            };
            match evaluate_snapshot(&snapshot, &rules_dir) {
                Ok(data) => print_json(Envelope::success(data, started)),
                Err(e) => {
                    print_json(Envelope::<()>::failure(e.to_string(), started));
                    std::process::exit(1);
                }
            }
        }
        Commands::ValidateCommands { commands_file } => {
            let raw = match fs::read_to_string(&commands_file) {
                Ok(r) => r,
                Err(e) => {
                    print_json(Envelope::<()>::failure(e.to_string(), started));
                    std::process::exit(1);
                }
            };
            let cmds: Vec<String> = raw
                .lines()
                .map(|l| l.trim().to_string())
                .filter(|l| !l.is_empty() && !l.starts_with('#'))
                .collect();
            let res = validate_routeros_commands(&cmds);
            print_json(Envelope::success(res, started));
        }
        Commands::ApplyRemediation {
            host,
            scope,
            port,
            transport,
            commands_file,
            allow_write,
            confirmed,
            mock,
        } => {
            let raw = match fs::read_to_string(&commands_file) {
                Ok(r) => r,
                Err(e) => {
                    print_json(Envelope::<()>::failure(e.to_string(), started));
                    std::process::exit(1);
                }
            };
            let cmds: Vec<String> = raw
                .lines()
                .map(|l| l.trim().to_string())
                .filter(|l| !l.is_empty() && !l.starts_with('#'))
                .collect();
            let cfg = RosConnectionConfig {
                host,
                port,
                transport: parse_transport(&transport),
                scope,
                timeout_ms: 4000,
                mock,
                mock_profile: "default".to_string(),
                read_only: !allow_write,
            };
            match apply_commands_safely(&cfg, &cmds, confirmed).await {
                Ok(rep) => print_json(Envelope::success(rep, started)),
                Err(e) => {
                    print_json(Envelope::<()>::failure(e.to_string(), started));
                    std::process::exit(1);
                }
            }
        }
    }
}
