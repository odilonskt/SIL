#!/usr/bin/env python3
"""Distribui um arquivo .env pelos destinos certos, sem nunca imprimir valores.

Uso: python scripts/sync-env.py <arquivo.env> [--apply] [--secret-id sil/prod/app]

Destinos (docs/DEPLOY_AWS.md):
  github-secret  só o que um workflow lê em `secrets.X` (ex.: ANTHROPIC_API_KEY, STAGING_*)
  github-var     só o que um workflow lê em `vars.X` (não sensível: URLs, ids)
  aws-secret     segredos de runtime (JWT, Mercado Pago, tokens/segredos de webhook dos bots, DATABASE_URL...)
                 -> AWS Secrets Manager, nunca GitHub: qualquer workflow leria
  ignorado       o resto (config comum vai na task definition do ECS)
Sem --apply só lista NOMES. Use um arquivo de PRODUÇÃO: o .env de desenvolvimento tem chaves de teste.
"""
import json, re, subprocess, sys
from pathlib import Path

SENSITIVE = re.compile(r"SECRET|TOKEN|KEY|PASSWORD|_PASS$|MAIL_USER|WEBHOOK|DATABASE_URL|REDIS_URL|SMTP_USER|MERCADOPAGO|DSN", re.I)
PLAIN = re.compile(r"(_MINUTES|_SECONDS|_MS|_DAYS|_TTL|_CURRENCIES|_ENABLED|MAX_TOKENS|_PER_MINUTE|_MAX|_MIN)$")


def parse(text):
    env = {}
    for line in text.splitlines():
        m = re.match(r"\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$", line)
        if m:
            v = m.group(2).strip()
            if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
                v = v[1:-1]
            env[m.group(1)] = v
    return env


def classify(env, gh_secrets, gh_vars):
    plan = {}
    for k, v in env.items():
        if not v:
            plan[k] = "vazio"
        elif k in gh_secrets:
            plan[k] = "github-secret"
        elif k in gh_vars and not SENSITIVE.search(k):
            plan[k] = "github-var"
        elif SENSITIVE.search(k) and not PLAIN.search(k) and not k.startswith("NEXT_PUBLIC_"):
            plan[k] = "aws-secret"
        else:
            plan[k] = "ignorado"
    return plan


def run(cmd, data):
    # valor só por stdin: não aparece em argv, histórico nem log
    r = subprocess.run(cmd, input=data, text=True, capture_output=True)
    if r.returncode:
        sys.exit(f"falhou: {' '.join(cmd[:4])}: {r.stderr.strip()[:200]}")


if __name__ == "__main__":
    assert classify({"A_TOKEN": "x", "NEXT_PUBLIC_API_URL": "u"}, set(), {"NEXT_PUBLIC_API_URL"}) == {
        "A_TOKEN": "aws-secret", "NEXT_PUBLIC_API_URL": "github-var"}
    assert classify({"AI_MAX_TOKENS": "1", "X_SECRET": ""}, set(), set()) == {"AI_MAX_TOKENS": "ignorado", "X_SECRET": "vazio"}
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    apply = "--apply" in sys.argv
    sid = sys.argv[sys.argv.index("--secret-id") + 1] if "--secret-id" in sys.argv else "sil/prod/app"
    if len(args) < 1:
        sys.exit(__doc__)
    env = parse(Path(args[0]).read_text(encoding="utf-8"))
    wf = "".join(p.read_text(encoding="utf-8") for p in Path(".github/workflows").glob("*.yml"))
    gh_secrets = set(re.findall(r"secrets\.([A-Z0-9_]+)", wf)) - {"GITHUB_TOKEN"}
    gh_vars = set(re.findall(r"vars\.([A-Z0-9_]+)", wf))
    plan = classify(env, gh_secrets, gh_vars)
    for dest in ("github-secret", "github-var", "aws-secret", "vazio", "ignorado"):
        names = sorted(k for k, d in plan.items() if d.startswith(dest))
        print(f"{dest:14} ({len(names)}): {' '.join(names)}")
    if not apply:
        sys.exit("\n(dry-run) nada foi enviado. Rode com --apply.")
    for k, d in plan.items():
        if d == "github-secret":
            run(["gh", "secret", "set", k], env[k])
        elif d == "github-var":
            run(["gh", "variable", "set", k, "--body", env[k]], None)  # não sensível por construção
    blob = json.dumps({k: env[k] for k, d in plan.items() if d == "aws-secret"})
    if blob != "{}":
        cmd = ["aws", "secretsmanager", "put-secret-value", "--secret-id", sid, "--secret-string", "file:///dev/stdin"]
        run(cmd, blob)
    print("\nenviado.")
