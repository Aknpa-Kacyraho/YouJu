from pathlib import Path

path = Path("/opt/youju/Caddyfile")
text = path.read_text(encoding="utf-8")

block = '''starfall.kacyraho.site {
	encode gzip
	@api path /api/*
	handle @api {
		reverse_proxy starfall-api:8787
	}
	handle {
		reverse_proxy starfall-web:80
	}
	@assets path /assets/*
	header @assets Cache-Control "public, max-age=31536000, immutable"
	@art path /art/*
	header @art Cache-Control "public, max-age=604800"
	@index path /
	header @index Cache-Control "no-cache"
	header {
		X-Content-Type-Options "nosniff"
		Referrer-Policy "strict-origin-when-cross-origin"
	}
}'''

lines = text.splitlines()
start = next(
    (i for i, line in enumerate(lines) if line.strip().startswith("starfall.kacyraho.site")),
    None,
)
if start is None:
    raise SystemExit("starfall block not found")

depth = 0
end = None
for i in range(start, len(lines)):
    depth += lines[i].count("{") - lines[i].count("}")
    if depth == 0 and i > start:
        end = i
        break
if end is None:
    raise SystemExit("starfall block end not found")

new_text = "\n".join(lines[:start] + block.splitlines() + lines[end + 1 :]) + "\n"
path.write_text(new_text, encoding="utf-8")
print(f"replaced lines {start + 1}-{end + 1}")
