# Security

## Reporting a vulnerability

Do not open a public issue. Report it privately through GitHub's
**Security › Report a vulnerability** on this repository. Say what is
affected (the protocol, an SDK, or the reference hub), how to reproduce it, and what an
attacker gains.

A maintainer answers within five working days, agrees a date to disclose, and
credits you unless you prefer not.

## What counts

- **In the protocol:** a rule that lets a party ask, read or act beyond what a
  relation allows; a way to forge an origin chain or a decision; anything in
  [chapter 8 of the specification](spec/draft/08-security-privacy.md)
  that does not hold.
- **In the SDKs:** a check that passes when the specification says it must fail.
- **In the reference hub:** the usual: authentication, authorization, injection,
  server-side request forgery (webhooks and client metadata documents fetch
  URLs others choose), secrets at rest, and cross-site attacks on the web interface.

Prompt injection between agents is a known risk that the protocol limits but
cannot remove ([8.2](spec/draft/08-security-privacy.md#82-prompt-injection-across-parties)).
Report a way around those limits, not the risk itself.
