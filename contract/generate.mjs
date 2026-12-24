/**
 * Writes `src/courier/contract.ts` from `contract/courier`: every type, error
 * code and method signature of the Courier API, with the contract's own words
 * as comments. `node contract/generate.mjs <waysdrop-api-spec checkout>` first
 * copies the contract from there. A schema shape this file does not know is an
 * error, never a guess.
 */
import { execFileSync } from "node:child_process";
import {
    cpSync,
    mkdirSync,
    readFileSync,
    realpathSync,
    writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const { parse } = createRequire(import.meta.url)("./lib/yaml.cjs");

export const CONTRACT_DIR = join(here, "courier");
export const CONTRACT_FILE = join(CONTRACT_DIR, "openapi/courier-api.yaml");
export const OUTPUT_FILE = join(here, "../src/courier/contract.ts");

export const readContract = () => parse(readFileSync(CONTRACT_FILE, "utf8"));

const EVENT_SCHEMAS = "schemas/webhooks/v2";
const EVENT_FIXTURES = "fixtures/webhooks/v2";
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

/** `[{ type, summary, description }]`, in the contract's order. */
export const eventsOf = (contract) =>
    Object.entries(contract.webhooks).map(([type, { post }]) => ({
        type,
        summary: post.summary,
        description: post.description,
    }));

/** `[{ name, method, path, operation }]`, in the contract's order. */
export const operationsOf = (contract) =>
    Object.entries(contract.paths).flatMap(([path, methods]) =>
        Object.entries(methods).map(([method, operation]) => ({
            name: operation.operationId,
            method: method.toUpperCase(),
            path,
            operation,
        })),
    );

/** Follows a local `$ref`. */
export function deref(contract, node) {
    if (!node.$ref) return node;
    return node.$ref
        .replace(/^#\//, "")
        .split("/")
        .reduce((at, key) => at[key], contract);
}

/** The schema of `data` in the success answer. */
export function answerOf(operation) {
    const [status, response] = Object.entries(operation.responses).find(([s]) =>
        s.startsWith("2"),
    );
    const media = response.content["application/json"];
    return {
        status: Number(status),
        example: media.example,
        schema: media.schema.allOf[1].properties.data,
    };
}

export const bodyOf = (operation) => {
    const content = operation.requestBody?.content;
    if (!content) return null;
    const [[type, media]] = Object.entries(content);
    return { type, schema: media.schema, example: media.example };
};

// ------------------------------------------------------------------- text

const pascal = (text) =>
    text.replace(/(?:^|[._])(\w)/g, (_, letter) => letter.toUpperCase());

function comment(text, pad = "") {
    if (!text) return "";
    const lines = text.trim().replace(/\*\//g, "* /").split("\n");
    if (lines.length === 1) return `${pad}/** ${lines[0]} */\n`;
    const body = lines.map((l) => `${pad} * ${l}`.trimEnd()).join("\n");
    return `${pad}/**\n${body}\n${pad} */\n`;
}

// ------------------------------------------------------------------ types

const componentName = (ref) => {
    if (ref.endsWith("/envelope.json")) return "CourierEvent";
    const name = /^#\/components\/schemas\/(\w+)$/.exec(ref)?.[1];
    if (!name) throw new Error(`Unknown $ref ${ref}`);
    return name;
};

const SCALARS = {
    string: "string",
    integer: "number",
    number: "number",
    boolean: "boolean",
    null: "null",
};

/**
 * One schema as a TypeScript type. `answer`: values we receive. Their enums are
 * `Open`, because a newer server may send a value this version does not know.
 */
function typeOf(contract, schema, { answer, pad = "" }) {
    const inner = (s) => typeOf(contract, s, { answer, pad });
    if (schema.$ref) {
        const name = componentName(schema.$ref);
        const isEnum = Boolean(contract.components.schemas[name]?.enum);
        return isEnum && answer ? `Open<${name}>` : name;
    }
    if ("const" in schema) return JSON.stringify(schema.const);
    if (schema.enum) {
        const words = schema.enum.filter((v) => v !== null);
        const union = words.map((v) => JSON.stringify(v)).join(" | ");
        const type = answer ? `Open<${union}>` : union;
        return schema.enum.includes(null) ? `${type} | null` : type;
    }
    const choice = schema.anyOf ?? schema.oneOf;
    if (choice) return choice.map(inner).join(" | ");
    if (schema.contentMediaType) return "CourierFile";
    if (Array.isArray(schema.type)) {
        return schema.type.map((type) => inner({ ...schema, type })).join(" | ");
    }
    if (schema.type === "array") return `Array<${inner(schema.items)}>`;
    if (schema.type === "object") {
        return schema.properties
            ? objectOf(contract, schema, { answer, pad })
            : "Record<string, unknown>";
    }
    const scalar = SCALARS[schema.type];
    if (!scalar) throw new Error(`Unknown schema ${JSON.stringify(schema)}`);
    return scalar;
}

function objectOf(contract, schema, { answer, pad }) {
    const required = new Set(schema.required ?? []);
    const deeper = `${pad}    `;
    const fields = Object.entries(schema.properties).map(
        ([name, field]) =>
            comment(field.description, deeper) +
            `${deeper}${name}${required.has(name) ? "" : "?"}: ` +
            `${typeOf(contract, field, { answer, pad: deeper })};\n`,
    );
    return `{\n${fields.join("")}${pad}}`;
}

/** The component schemas a request body reaches. */
function requestSchemas(contract) {
    const seen = new Set();
    const visit = (node) => {
        if (node === null || typeof node !== "object") return;
        if (typeof node.$ref === "string") {
            const name = componentName(node.$ref);
            if (seen.has(name)) return;
            seen.add(name);
            visit(contract.components.schemas[name]);
        }
        Object.values(node).forEach(visit);
    };
    for (const { operation } of operationsOf(contract)) {
        visit(bodyOf(operation)?.schema);
    }
    return seen;
}

// The SDK opens these itself: a caller gets `data` or a `CourierError`.
const ENVELOPES = ["ApiSuccessResponse", "ApiErrorResponse"];
const ERROR_CODES = "CourierErrorCode";

function schemaTypes(contract) {
    const asked = requestSchemas(contract);
    return Object.entries(contract.components.schemas)
        .filter(([name]) => !ENVELOPES.includes(name) && name !== ERROR_CODES)
        .map(([name, schema]) => {
            // A named enum is the list we know; `Open` is added where it is used.
            const answer = !schema.enum && !asked.has(name);
            return (
                comment(schema.description) +
                `export type ${name} = ${typeOf(contract, schema, { answer })};\n`
            );
        });
}

// ------------------------------------------------------------ error codes

/** `[{ code, status, meaning, todo }]` from the table in the contract. */
export function errorCodesOf(contract) {
    const schema = contract.components.schemas[ERROR_CODES];
    const rows = new Map(
        [...schema.description.matchAll(/^\| `(\w+)` \| (\d+) \| (.+?) \| (.+?) \|$/gm)].map(
            ([, code, status, meaning, todo]) => [
                code,
                { code, status: Number(status), meaning, todo },
            ],
        ),
    );
    return schema.enum.map((code) => {
        const row = rows.get(code);
        if (!row) throw new Error(`${code} is not in the table`);
        return row;
    });
}

function errorCodes(contract) {
    const rows = errorCodesOf(contract).map(
        ({ code, status, meaning, todo }) =>
            comment(`${meaning}\n\n${todo}`, "    ") + `    ${code}: ${status},\n`,
    );
    return (
        comment(
            "Every error code of the Courier API with its HTTP status: what it means, and what to do. New codes can appear: fall back on `statusCode`.",
        ) +
        `export const COURIER_ERROR_STATUS = {\n${rows.join("")}} as const;\n\n` +
        comment("An error code this version of the SDK knows.") +
        `export type ${ERROR_CODES} = keyof typeof COURIER_ERROR_STATUS;\n`
    );
}

// ---------------------------------------------------------------- methods

const isPage = (contract, schema) =>
    Boolean(deref(contract, schema).properties?.page);

function signature(contract, { name, operation }) {
    const parameters = (operation.parameters ?? []).map((p) => deref(contract, p));
    const answer = answerOf(operation).schema;
    const args = parameters
        .filter((p) => p.in === "path")
        .map((p) => `${p.name}: string`);
    const body = bodyOf(operation);
    if (body) args.push(`body: ${componentName(body.schema.$ref)}`);

    const query = parameters.filter((p) => p.in === "query");
    const queryName = `${pascal(name)}Query`;
    if (query.length) {
        args.push(`query${query.some((p) => p.required) ? "" : "?"}: ${queryName}`);
    }
    const keyed = parameters.some((p) => p.name === "Idempotency-Key");
    args.push(`options?: ${keyed ? "WriteOptions" : "RequestOptions"}`);

    const data = typeOf(contract, answer, { answer: true });
    const result = isPage(contract, answer)
        ? `PageRequest<${typeOf(contract, deref(contract, answer).properties.items.items, { answer: true })}>`
        : `Promise<${data}>`;

    const [about] = operation.description.split(
        /\n\n(?:\*\*Errors to handle\*\*|Any call can also)/,
    );
    const codes = operation["x-error-codes"].filter(
        (code) => !/^(API_KEY_|IDEMPOTENCY_)/.test(code),
    );
    const errors = codes.length
        ? `\n\n**Errors to handle:** ${codes.map((c) => `\`${c}\``).join(", ")}.`
        : "";
    const queryType =
        query.length === 0
            ? ""
            : `export type ${queryName} = ${objectOf(
                  contract,
                  {
                      required: query.filter((p) => p.required).map((p) => p.name),
                      properties: Object.fromEntries(
                          query.map((p) => [
                              p.name,
                              { ...p.schema, description: p.description },
                          ]),
                      ),
                  },
                  { answer: false, pad: "" },
              )};\n`;
    return {
        queryType,
        method:
            comment(`${operation.summary}.\n\n${about}${errors}`, "    ") +
            `    ${name}(${args.join(", ")}): ${result};\n`,
    };
}

// ----------------------------------------------------------------- events

function eventTypes(contract) {
    const events = eventsOf(contract).map(({ type, summary, description }) => {
        const schema = readJson(join(CONTRACT_DIR, EVENT_SCHEMAS, `${type}.v1.json`));
        const name = `${pascal(type)}Event`;
        const object = objectOf(contract, schema.$defs.Object, {
            answer: true,
            pad: "",
        });
        return {
            type,
            name,
            text:
                comment(`\`${type}\`: ${summary}\n\n${description}`) +
                `export type ${name} = CourierEventOf<${JSON.stringify(type)}, ${object}>;\n`,
        };
    });
    const list = events.map((e) => `    ${JSON.stringify(e.type)},\n`).join("");
    return [
        ...events.map((e) => e.text),
        comment("The nine event types Waysdrop sends a courier company.") +
            `export const COURIER_EVENT_TYPES = [\n${list}] as const;\n`,
        `export type CourierEventType = (typeof COURIER_EVENT_TYPES)[number];\n`,
        comment(
            "An event. Switch on `type`, and `data.object` has that event's fields. New types can appear: do nothing for one you don't know.",
        ) +
            `export type CourierEvent =\n${events.map((e) => `    | ${e.name}`).join("\n")};\n`,
    ];
}

// ------------------------------------------------------------------- file

export function generate(contract = readContract()) {
    const signatures = operationsOf(contract).map((o) => signature(contract, o));
    return [
        "// Made by contract/generate.mjs from the API contract. Do not edit: run `npm run contract`.\n",
        `import type { Open, RequestOptions, WriteOptions } from "./options.js";\n` +
            `import type { CourierEventOf } from "./events.js";\n` +
            `import type { CourierFile } from "./files.js";\n` +
            `import type { PageRequest } from "./pages.js";\n`,
        errorCodes(contract),
        ...schemaTypes(contract),
        ...eventTypes(contract),
        ...signatures.map((s) => s.queryType).filter(Boolean),
        comment(
            "Every call of the Courier API. The names are the operation names of the API: an error or a guide that says `getPickupCode` means this method.",
        ) +
            `export interface CourierApi {\n${signatures.map((s) => s.method).join("\n")}}\n`,
    ].join("\n");
}

function copyFrom(spec) {
    const git = (...args) =>
        execFileSync("git", ["-C", spec, ...args], { encoding: "utf8" }).trim();
    const copy = (path) =>
        cpSync(join(spec, path), join(CONTRACT_DIR, path), { recursive: true });
    mkdirSync(CONTRACT_DIR, { recursive: true });
    copy("openapi/courier-api.yaml");
    copy(`${EVENT_SCHEMAS}/envelope.json`);
    copy(`${EVENT_FIXTURES}/signature.json`);
    for (const { type } of eventsOf(readContract())) {
        copy(`${EVENT_SCHEMAS}/${type}.v1.json`);
        copy(`${EVENT_FIXTURES}/${type}.json`);
    }
    const source = {
        repository: "waysdrop-api-spec",
        commit: git("rev-parse", "HEAD"),
        changed: git("status", "--porcelain") !== "",
    };
    writeFileSync(
        join(CONTRACT_DIR, "SOURCE.json"),
        `${JSON.stringify(source, null, 4)}\n`,
    );
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [spec] = process.argv.slice(2);
    if (spec) copyFrom(spec);
    writeFileSync(OUTPUT_FILE, generate());
}
