# Constraint‑Driven Software Development Example

This repository demonstrates **Executable Architecture** constraints for drift‑free, AI‑assisted software development.  It contains a minimal Node.js project organized into four layers - `controllers`, `usecases`, `domain`, and `infrastructure` - and a simple **Architecture Constraint Language (ACL)** file that encodes the rules our system must obey.  A script (`checkArchitecture.js`) parses the ACL and scans the source tree to ensure the rules are not violated.  When run in a continuous integration (CI) pipeline, violations cause the build to fail, preventing architectural drift.

## Motivation

As AI coding agents become powerful, they can produce large volumes of code quickly.  However, without guardrails they may silently drift into architectures that violate fundamental design principles.  By expressing architectural invariants as **executable tests**, we make undesirable designs impossible to merge.  This idea draws on lessons from systems like [ArchUnit for Java](https://www.archunit.org/userguide/html/000_Index.html#:~:text=4), which allow developers to enforce layered architectures and detect dependency cycles as part of a test suite.  Our goal is to extend these ideas across layers (dependencies), communication policies, state mutation, temporal constraints and resource limits.

## Project structure

```text
executable‑architecture/
│
├── src/                 # Application code organized by layer
│   ├── controllers/     # Adapters that handle external input and call use cases
│   │   └── orderController.js
│   ├── usecases/        # Application services / orchestrators
│   │   └── createOrder.js
│   ├── domain/          # Pure domain model without infrastructure dependencies
│   │   └── order.js
│   └── infrastructure/  # Persistence, messaging, external systems
│       ├── database.js
│       └── eventBus.js
│
├── architecture.acl     # Declarative architecture rules
├── checkArchitecture.js # Script that enforces ACL rules
├── package.json
└── README.md
```

### Layers

* **Controllers** – Receive input (e.g., HTTP requests) and delegate to use cases.  They must not contain business logic or talk directly to the database.
* **Usecases** – Orchestrate domain logic and infrastructure.  They create domain entities, persist them and emit domain events.  Use cases are **asynchronous** so they never block request threads.
* **Domain** – Contains pure domain entities (aggregates, value objects) with no dependencies on infrastructure.  By keeping this layer pure we avoid architecture tangles.
* **Infrastructure** – Adapters for persistence, messaging and other external concerns.  This layer depends on the domain but not vice‑versa.

### Sample code

* `src/domain/order.js` defines a simple `Order` aggregate.  It exposes a `create` factory method that validates input and constructs an `Order` instance.
* `src/usecases/createOrder.js` implements a use case that constructs a new order, persists it via the database adapter and publishes a domain event.  The use case is marked `async` and uses `await publishEvent()` to ensure events are dispatched asynchronously.
* `src/controllers/orderController.js` simulates an HTTP controller that calls the use case.  The controller does **not** access the database directly.
* `src/infrastructure/database.js` and `src/infrastructure/eventBus.js` are minimal adapters.  They simulate a database with an in‑memory array and an event bus implemented with `setTimeout` to process events asynchronously.

## Architecture Constraint Language (ACL)

The `architecture.acl` file contains declarative rules describing the expected architecture.  The language is small and human‑readable:

```acl
## Dependency rules
domain has no dependencies
controllers depend on usecases
usecases depend on domain
usecases depend on infrastructure

## Communication rules
all usecases publish domain events
domain events are asynchronous

## State rules
only usecases mutate state

## Temporal rules
event handlers must be async

## Resource rules
max db queries per request = 3
```

Interpretation of the rules:

* **Dependency rules** –  The domain layer must not import code from any other layer.  Controllers may import use cases.  Use cases may import domain and infrastructure.  These rules prevent unintended coupling and align with the layered architecture checks described in [ArchUnit’s documentation](https://www.archunit.org/userguide/html/000_Index.html#:~:text=4).
* **Communication rules** –  Every use case must publish at least one domain event and must `await` the publish call, enforcing asynchronous event dispatch.  This prevents silent drift into synchronous event handling.
* **State rules** –  Only use cases may perform database writes (or other side effects).  If a controller or domain file calls `save*` or `db.query()`, the check will fail.
* **Temporal rules** –  All registered event handlers in the infrastructure must be declared as `async`.  Synchronous handlers are flagged because they may block event loops or request threads.
* **Resource rules** –  Each use case may perform at most three database queries to avoid N+1 query problems.  The limit is configurable per project.

## Enforcing constraints

The `checkArchitecture.js` script reads the ACL file, scans the source tree and exits with a non‑zero status code if any rule is violated.  It groups dependency rules by layer so that multiple `depend on` statements are merged (allowing a layer to depend on several other layers).  For example, `usecases depend on domain` and `usecases depend on infrastructure` together allow imports from both.

Run the checks via npm:

```bash
cd executable‑architecture
npm test
```

If all rules pass you’ll see:

```text
All architecture constraints satisfied ✅
```

Otherwise the script reports detailed violations, such as unexpected imports or missing event publications.  Integrating this script into your CI pipeline (e.g., GitHub Actions) ensures that PRs which violate architectural constraints cannot be merged.  This aligns with the concept that architecture should “fail fast” like unit tests.

## Extensibility

This example is intentionally small but can be extended in several ways:

1. **Custom rules** –  You can define additional categories such as naming conventions, code ownership or project‑specific policies.  Extend `checkArchitecture.js` with new pattern detectors or integrate static analysis tools like ESLint, Semgrep or TypeScript’s AST via ts‑morph for richer checks.
2. **Alternative languages** –  The ACL syntax is simple enough to implement in other ecosystems.  For Java, libraries like ArchUnit already provide fluent APIs to express layer checks and can be combined with policy tests.  For .NET there is NetArchTest.  Similar concepts exist for Python (pylint plugins) and PHP (deptrac).
3. **Runtime constraints** –  For performance rules (e.g., latency thresholds or concurrency limits), integrate instrumentation or tracing.  For example, wrap database clients to count queries and measure durations, then assert them during test runs.
4. **AI integration** –  When using AI coding agents (e.g., ChatGPT or Codex) to implement features, run the constraint suite after each generation.  The agent receives precise feedback about which architectural rules were violated and can adjust its implementation accordingly.  This turns architecture into executable guidance rather than static documentation.

## Contributing

This project is a proof of concept.  Contributions are welcome!  Ideas include:

* Implementing a full parser for the ACL syntax.
* Integrating with ESLint/TSLint to reuse existing rules.
* Providing language‑agnostic examples (e.g., Python, Java, C#).
* Creating a VS Code extension that runs architecture checks on save.

By publishing this tool under an open source license, we invite the community to build upon it and adapt it to their own development practices.  Executable architecture constraints bring the same discipline and automation to high‑level design that unit tests brought to behaviour, helping us limit “infinite error” in software design.