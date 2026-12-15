# Shared test cases

[`rules.json`](rules.json) holds the cases for Entente's rules: parsing
`may_ask`, what `*` covers, what each side of each kind may ask, whether a
request is allowed, held for a person or refused, which decisions close a
task, which data classes may leave each side, extension names, shared
skills and relation profiles against their vocabularies, which kinds a
party's modules bring, and the error codes. The TypeScript and the Python
SDK both run every case, so they cannot drift apart.

Add a case here when you change a rule, before you change either SDK.
