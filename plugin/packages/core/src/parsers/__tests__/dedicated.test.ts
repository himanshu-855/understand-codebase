import { describe, expect, it } from "vitest";
import { createDefaultParserRegistry } from "../default-registry.js";

describe("dedicated parsers", () => {
  const registry = createDefaultParserRegistry();

  it("detects Docker Compose, GitHub Actions, Kubernetes, and OpenAPI in YAML", async () => {
    const compose = await registry.parseFile({
      filePath: "docker-compose.yml",
      language: "YAML",
      content: "services:\n  api:\n    image: node:22\n  db:\n    image: postgres:16\n",
    });
    expect(compose.result.variants).toContain("Docker Compose");
    expect(compose.result.symbols.map((s) => s.name)).toEqual(["api", "db"]);

    const gha = await registry.parseFile({
      filePath: ".github/workflows/ci.yml",
      language: "YAML",
      content: "name: CI\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n",
    });
    expect(gha.result.variants).toContain("GitHub Actions");
    expect(gha.result.fileNodeType).toBe("pipeline");

    const k8s = await registry.parseFile({
      filePath: "k8s/deploy.yaml",
      language: "YAML",
      content: "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\n",
    });
    expect(k8s.result.variants).toContain("Kubernetes");
    expect(k8s.result.fileNodeType).toBe("resource");

    const openapi = await registry.parseFile({
      filePath: "openapi.yaml",
      language: "YAML",
      content: "openapi: 3.0.0\npaths:\n  /users:\n    get: {}\n",
    });
    expect(openapi.result.variants).toContain("OpenAPI");
    expect(openapi.result.fileNodeType).toBe("schema");
    expect(openapi.result.symbols).toEqual([
      { kind: "endpoint", name: "/users", lineRange: [1, 1] },
    ]);
  });

  it("parses SQL tables, GraphQL types, Protobuf services, Terraform resources, and Markdown links", async () => {
    const sql = await registry.parseFile({
      filePath: "schema.sql",
      language: "SQL",
      content: "CREATE TABLE users (id INT PRIMARY KEY);\n",
    });
    expect(sql.result.fileNodeType).toBe("schema");
    expect(sql.result.symbols.map((s) => s.name)).toEqual(["users"]);

    const gql = await registry.parseFile({
      filePath: "schema.graphql",
      language: "GraphQL",
      content: "type User { id: ID! }\n",
    });
    expect(gql.result.symbols.map((s) => s.name)).toEqual(["User"]);

    const proto = await registry.parseFile({
      filePath: "api.proto",
      language: "Protobuf",
      content: 'import "common.proto";\nmessage Req {}\nservice Auth {}\n',
    });
    expect(proto.result.imports[0]?.source).toBe("common.proto");
    expect(proto.result.symbols.map((s) => s.name)).toEqual(["Req", "Auth"]);

    const tf = await registry.parseFile({
      filePath: "main.tf",
      language: "Terraform",
      content: 'resource "aws_s3_bucket" "assets" {}\n',
    });
    expect(tf.result.symbols.map((s) => s.name)).toEqual(["aws_s3_bucket.assets"]);

    const md = await registry.parseFile({
      filePath: "README.md",
      language: "Markdown",
      content: "See [Guide](./docs/guide.md) and [Site](https://example.com).\n",
    });
    expect(md.result.fileNodeType).toBe("document");
    expect(md.result.imports.map((i) => i.source)).toEqual(["./docs/guide.md"]);
  });

  it("reports invalid JSON without throwing", async () => {
    const bad = await registry.parseFile({
      filePath: "broken.json",
      language: "JSON",
      content: "{ invalid json",
    });
    expect(bad.diagnostic).toBeDefined();
    expect(bad.diagnostic?.fatal).toBe(false);
  });
});
