const path = require("path");

/**
 * EJS template renderer adapter.
 * Lazy-requires `ejs` only when rendering without an injected `renderFile`.
 */
class EjsTemplateRenderer {
  constructor({
    templatesDir = path.join(__dirname, "../../email_templates"),
    extension = ".ejs",
    renderFile = null,
  } = {}) {
    this.templatesDir = templatesDir;
    this.extension = extension;
    this.renderFile = renderFile;
  }

  getRenderFile() {
    if (!this.renderFile) {
      // eslint-disable-next-line global-require
      const ejs = require("ejs");
      this.renderFile = ejs.renderFile;
    }
    return this.renderFile;
  }

  async render(templateName, data = {}) {
    const filePath = path.join(
      this.templatesDir,
      `${templateName}${this.extension}`,
    );
    const renderFile = this.getRenderFile();
    return renderFile(filePath, data);
  }
}

module.exports = EjsTemplateRenderer;
