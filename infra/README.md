# LLM proxy infrastructure

The SAM template deploys the streaming proxy in [`src/lambda/handler.ts`](../src/lambda/handler.ts)
behind a Lambda Function URL with `InvokeMode: RESPONSE_STREAM`.

The browser keeps calling the vendor wire format. Only the base URL changes:

| UI Base URL | Upstream |
|---|---|
| `https://<function-url>/openai/v1` | `https://api.openai.com/v1` |
| `https://<function-url>/anthropic/v1` | `https://api.anthropic.com/v1` |
| `https://<function-url>/compat/v1` | `OPENAI_COMPATIBLE_UPSTREAM` |

Provider keys live in Lambda environment variables and never reach the browser.
The browser sends only the revocable `PROXY_TOKEN` in the settings panel's API
key field.

## Prerequisites

- [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html)
  (`sam`) and, for `sam validate --lint`, [cfn-lint](https://github.com/aws-cloudformation/cfn-lint).
  Neither is a repository dependency.
- AWS credentials for the target account/region.
- The two secrets created before the first deploy (dynamic references resolve at
  deploy time).

## Create the secrets

The template reads the whole `SecretString` as the key, so store the raw key:

```bash
aws secretsmanager create-secret \
  --name roadmap/openai \
  --secret-string "$OPENAI_API_KEY"

aws secretsmanager create-secret \
  --name roadmap/anthropic \
  --secret-string "$ANTHROPIC_API_KEY"
```

If you already use JSON secrets, point `OpenAISecretName`/`AnthropicSecretName`
at names whose `SecretString` is the raw key, or adapt the `{{resolve:...}}`
reference in the template to use a JSON key (for example `:SecretString:apiKey`).

The optional compatible upstream has no secret in the template; pass
`OpenAICompatibleApiKey` (a `NoEcho` parameter) or leave it empty for a keyless
upstream that Lambda can reach.

## Deploy

```bash
cd infra
sam validate --lint
sam build
sam deploy --guided \
  --parameter-overrides \
    ProxyToken='replace-with-a-long-random-token' \
    AllowedOrigin='https://your-ui-origin.example' \
    OpenAICompatibleUpstream='https://api.groq.com/openai'
```

Useful parameters:

| Parameter | Default | Notes |
|---|---|---|
| `ProxyToken` | — | Required, `NoEcho`, at least 16 characters |
| `AllowedOrigin` | `*` | Set the deployed UI origin in production |
| `OpenAISecretName` | `roadmap/openai` | Secrets Manager name, raw key as `SecretString` |
| `AnthropicSecretName` | `roadmap/anthropic` | Secrets Manager name, raw key as `SecretString` |
| `OpenAICompatibleUpstream` | empty | Disables `/compat/v1` when empty |
| `OpenAICompatibleApiKey` | empty | `NoEcho`, optional for keyless upstreams |

The `ProxyUrl` output is the Function URL. CORS is emitted by the handler, not by
the Function URL configuration, so success, error and preflight responses all
carry the same headers.

## Point the UI at it

1. Open **Settings**.
2. Pick the provider.
3. **Base URL**: `<ProxyUrl>` plus `/openai/v1`, `/anthropic/v1` or `/compat/v1`.
4. **API key or proxy token**: the `ProxyToken` value.
5. **Model**: the upstream model name (the proxy does not rewrite it).

The request body is forwarded byte-for-byte, so model names, parameters and
streaming flags behave exactly as they do against the provider directly.

## Run locally

`sam local` cannot invoke a `RESPONSE_STREAM` Function URL. Use the in-repo
harness instead:

```bash
PROXY_TOKEN=dev-token \
ANTHROPIC_API_KEY=sk-ant-... \
OPENAI_COMPATIBLE_UPSTREAM=http://127.0.0.1:11434/v1 \
pnpm lambda:local
```

It bundles the handler with esbuild and serves it at
`http://localhost:8787/<provider>/v1`. Use the same token in the settings panel.

## Security notes

- The Function URL is public; the token is the only access control. Rotate
  `ProxyToken` to revoke every browser at once. Add API Gateway/IAM auth or a
  rate limiter before exposing the proxy to untrusted users.
- Keys are stored in Secrets Manager and injected server-side. Client-supplied
  `authorization`, `x-api-key`, `x-proxy-token`, cookies and
  `anthropic-dangerous-direct-browser-access` are stripped.
- The handler never logs a credential or a request body.
- A localhost upstream (for example Ollama on your laptop) is **not** reachable
  through the deployed proxy. Keep localhost endpoints direct and keyless in the
  UI; the proxy only helps for upstreams Lambda can see.
- The Function URL streaming limit (15 minutes) and the Lambda timeout (300 s in
  this template) apply. The client's existing 60 s time-to-first-byte timeout is
  unchanged.
