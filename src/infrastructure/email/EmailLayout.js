/**
 * Default HTML banner layout decorator for outbound emails.
 * Keeps application branding/markup out of the provider-agnostic `EmailProvider`.
 */
class BannerLayout {
  constructor({ baseUrl = null, bannerPath = "/images/uriel_bg.png", alt = "Banner" } = {}) {
    this.baseUrl = baseUrl || null;
    this.bannerPath = bannerPath;
    this.alt = alt;
  }

  wrap(htmlContent) {
    if (!this.baseUrl) {
      return htmlContent;
    }
    const normalizedBaseUrl = String(this.baseUrl).replace(/\/+$/, "");
    const imageUrl = `${normalizedBaseUrl}${this.bannerPath}`;
    return `
      <div style="text-align: center;">
        <img src="${imageUrl}" alt="${this.alt}" style="width: 100%; max-width: 600px;" />
      </div>
      <div>${htmlContent}</div>
    `;
  }
}

function createBannerLayout(options = {}) {
  return new BannerLayout(options);
}

module.exports = {
  BannerLayout,
  createBannerLayout,
};
