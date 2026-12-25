const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  EmailProvider,
  NoopTransport,
} = require("../../src/infrastructure/email/EmailProvider");
const EjsTemplateRenderer = require("../../src/infrastructure/email/EjsTemplateRenderer");
const SendGridTransport = require("../../src/infrastructure/email/transports/SendGridTransport");
const SmtpTransport = require("../../src/infrastructure/email/transports/SmtpTransport");
const {
  createEmailProvider,
  createBannerLayout,
  createTransport,
  registerTransport,
  resolveProviderName,
} = require("../../src/infrastructure/email");

const noopLogger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

describe("EmailProvider dependency injection & transport abstraction", () => {
  it("has zero coupling to concrete providers, template engines, branding markup, config, or env", () => {
    const source = fs.readFileSync(
      path.join(__dirname, "../../src/infrastructure/email/EmailProvider.js"),
      "utf8",
    );
    assert.doesNotMatch(source, /@sendgrid\/mail|SendGridTransport/i);
    assert.doesNotMatch(source, /nodemailer|SmtpTransport/i);
    assert.doesNotMatch(source, /require\(["']ejs["']\)/);
    assert.doesNotMatch(source, /require\(["']\.\.\/\.\.\/config/);
    assert.doesNotMatch(source, /uriel_bg\.png|wrapHtmlWithBanner|Banner/i);
    assert.doesNotMatch(source, /process\.env/);
  });

  it("decorates HTML only when a layout is injected (BannerLayout SRP)", () => {
    const layout = createBannerLayout({ baseUrl: "https://uriel.app/" });
    const wrapped = layout.wrap("<p>Hello</p>");
    assert.match(wrapped, /https:\/\/uriel\.app\/images\/uriel_bg\.png/);
    assert.match(wrapped, /<p>Hello<\/p>/);

    const emptyLayout = createBannerLayout({ baseUrl: null });
    assert.equal(emptyLayout.wrap("<p>Hello</p>"), "<p>Hello</p>");
  });

  it("defaults to NoopTransport when no transport is injected", async () => {
    const provider = new EmailProvider({ logger: noopLogger });

    assert.ok(provider.transport instanceof NoopTransport);
    assert.equal(provider.isConfigured(), false);
    const sent = await provider.sendEmail(
      "ada@example.com",
      "Hello",
      "<p>Hi</p>",
    );
    assert.equal(sent, false);
  });

  it("respects injected from/baseUrl even when process.env values are set", async () => {
    const prevFrom = process.env.EMAIL_FROM;
    const prevBase = process.env.APP_BASE_URL;
    process.env.EMAIL_FROM = "env-override@example.com";
    process.env.APP_BASE_URL = "http://env-override.local";

    try {
      const delivered = [];
      const customTransport = {
        isConfigured: () => true,
        send: async (msg) => {
          delivered.push(msg);
          return { accepted: true, statusCode: 200 };
        },
      };

      const provider = new EmailProvider({
        transport: customTransport,
        from: "team@uriel.app",
        layout: createBannerLayout({ baseUrl: "https://uriel.app/" }),
        logger: noopLogger,
        templateRenderer: async (templatePath, data) =>
          `<p>Welcome ${data.name}</p>`,
      });

      assert.equal(provider.isConfigured(), true);
      const ok = await provider.sendTemplateEmail({
        to: "ada@example.com",
        subject: "Welcome",
        template: "welcome",
        data: { name: "Ada" },
        text: "Welcome Ada",
      });

      assert.equal(ok, true);
      assert.equal(delivered.length, 1);
      assert.equal(delivered[0].from, "team@uriel.app");
      assert.equal(delivered[0].to, "ada@example.com");
      assert.equal(delivered[0].subject, "Welcome");
      assert.equal(delivered[0].text, "Welcome Ada");
      assert.match(delivered[0].html, /Welcome Ada/);
      assert.match(
        delivered[0].html,
        /https:\/\/uriel\.app\/images\/uriel_bg\.png/,
      );
    } finally {
      if (prevFrom === undefined) delete process.env.EMAIL_FROM;
      else process.env.EMAIL_FROM = prevFrom;
      if (prevBase === undefined) delete process.env.APP_BASE_URL;
      else process.env.APP_BASE_URL = prevBase;
    }
  });

  it("supports an injected object templateRenderer (EjsTemplateRenderer adapter)", async () => {
    const captured = [];
    const renderer = new EjsTemplateRenderer({
      templatesDir: "/virtual/templates",
      renderFile: async (filePath, data) => {
        captured.push({ filePath, data });
        return `<h1>Hi ${data.name}</h1>`;
      },
    });
    const delivered = [];
    const provider = new EmailProvider({
      transport: {
        isConfigured: () => true,
        send: async (msg) => {
          delivered.push(msg);
          return { accepted: true, statusCode: 202 };
        },
      },
      templateRenderer: renderer,
      from: "noreply@uriel.app",
      logger: noopLogger,
    });

    const ok = await provider.sendTemplateEmail({
      to: "grace@example.com",
      subject: "Hello",
      template: "welcome",
      data: { name: "Grace" },
    });

    assert.equal(ok, true);
    assert.equal(captured[0].filePath, "/virtual/templates/welcome.ejs");
    assert.equal(delivered[0].html, "<h1>Hi Grace</h1>");
  });

  it("SendGridTransport adapts @sendgrid/mail client via constructor injection without reading process.env", async () => {
    const prevKey = process.env.SENDGRID_API_KEY;
    process.env.SENDGRID_API_KEY = "SG.should-be-ignored";

    try {
      const unconfigured = new SendGridTransport();
      assert.equal(unconfigured.isConfigured(), false);

      const calls = [];
      const fakeSgClient = {
        setApiKey: (key) => calls.push({ setApiKey: key }),
        send: async (msg) => {
          calls.push({ send: msg });
          return [{ statusCode: 202 }];
        },
      };

      const transport = new SendGridTransport({
        apiKey: "SG.test-key",
        client: fakeSgClient,
      });
      const provider = new EmailProvider({
        transport,
        from: "team@uriel.app",
        logger: noopLogger,
      });

      const ok = await provider.sendEmail(
        "ada@example.com",
        "Test",
        "<p>Body</p>",
      );
      assert.equal(ok, true);
      assert.equal(calls[0].setApiKey, "SG.test-key");
      assert.equal(calls[1].send.to, "ada@example.com");
    } finally {
      if (prevKey === undefined) delete process.env.SENDGRID_API_KEY;
      else process.env.SENDGRID_API_KEY = prevKey;
    }
  });

  it("SmtpTransport adapts nodemailer transporter via constructor injection", async () => {
    const sent = [];
    const fakeTransporter = {
      sendMail: async (msg) => {
        sent.push(msg);
        return { accepted: [msg.to], messageId: "<msg-1@test>" };
      },
    };

    const transport = new SmtpTransport({ transporter: fakeTransporter });
    const provider = new EmailProvider({
      transport,
      from: "team@uriel.app",
      logger: noopLogger,
    });

    assert.equal(provider.isConfigured(), true);
    const ok = await provider.sendEmail(
      "ada@example.com",
      "SMTP Test",
      "<p>Hello SMTP</p>",
      "Hello SMTP",
    );
    assert.equal(ok, true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, "ada@example.com");
    assert.equal(sent[0].text, "Hello SMTP");
  });

  it("resolves providers through the extensible transport registry", async () => {
    assert.equal(resolveProviderName(null, {}), "noop");
    assert.equal(resolveProviderName(null, { sendgridKey: "SG.x" }), "sendgrid");
    assert.equal(resolveProviderName(null, { smtp: { host: "mail.local" } }), "smtp");
    assert.equal(resolveProviderName("smtp", { sendgridKey: "SG.x" }), "smtp");

    const customRegistry = new Map();
    const sent = [];
    registerTransport(
      "memory",
      () => ({
        isConfigured: () => true,
        send: async (msg) => {
          sent.push(msg);
          return { accepted: true, statusCode: 200 };
        },
      }),
      customRegistry,
    );

    const provider = createEmailProvider({
      provider: "memory",
      registry: customRegistry,
      config: {
        appBaseUrl: "https://example.test",
        email: { from: "noreply@example.test" },
      },
      logger: noopLogger,
    });

    assert.equal(await provider.sendEmail("a@b.test", "Hi", "<p>Hey</p>"), true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].from, "noreply@example.test");

    assert.throws(
      () => createTransport({ provider: "unknown", registry: customRegistry }),
      /Unknown email transport provider "unknown"/,
    );
  });
});
