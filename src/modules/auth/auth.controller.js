const path = require("path");
const asyncHandler = require("../../shared/utils/asyncHandler");

const GENERIC_RESET_RESPONSE =
  "If an account with that email exists, a password reset link has been sent.";

class AuthController {
  constructor(
    authService,
    {
      tokenService,
      emailConfirmationService,
      passwordResetService,
      isProduction = () => process.env.NODE_ENV === "production",
      getAppBaseUrl = () => process.env.APP_BASE_URL || null,
    } = {},
  ) {
    this.authService = authService;
    this.tokenService = tokenService || authService;
    this.emailConfirmationService = emailConfirmationService || authService;
    this.passwordResetService = passwordResetService || authService;
    this.isProduction =
      typeof isProduction === "function"
        ? isProduction
        : () => Boolean(isProduction);
    this.getAppBaseUrl =
      typeof getAppBaseUrl === "function" ? getAppBaseUrl : () => getAppBaseUrl;

    this.register = asyncHandler(this.register.bind(this));
    this.login = asyncHandler(this.login.bind(this));
    this.logout = asyncHandler(this.logout.bind(this));
    this.logoutAll = asyncHandler(this.logoutAll.bind(this));
    this.listSessions = asyncHandler(this.listSessions.bind(this));
    this.revokeSession = asyncHandler(this.revokeSession.bind(this));
    this.refresh = asyncHandler(this.refresh.bind(this));
    this.confirmEmail = asyncHandler(this.confirmEmail.bind(this));
    this.requestPasswordReset = asyncHandler(
      this.requestPasswordReset.bind(this),
    );
    this.confirmPasswordReset = asyncHandler(
      this.confirmPasswordReset.bind(this),
    );
  }

  resolveHostUrl(req) {
    return this.getAppBaseUrl() || `${req.protocol}://${req.get("host")}`;
  }

  setRefreshCookie(res, refreshToken) {
    const prod = this.isProduction();
    res.cookie("refresh-token", refreshToken, {
      httpOnly: true,
      sameSite: prod ? "None" : "Lax",
      secure: prod,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }

  clearRefreshCookie(res) {
    const prod = this.isProduction();
    res.clearCookie("refresh-token", {
      httpOnly: true,
      sameSite: prod ? "None" : "Lax",
      secure: prod,
    });
  }

  extractClientMeta(req) {
    const userAgent =
      typeof req.get === "function"
        ? req.get("user-agent")
        : req.headers?.["user-agent"];
    return {
      deviceInfo: userAgent ? String(userAgent).slice(0, 255) : null,
      ipAddress: req.ip ? String(req.ip).slice(0, 64) : null,
    };
  }

  async register(req, res) {
    const hostUrl = this.resolveHostUrl(req);
    const { accessToken, refreshToken, user } = await this.authService.register(
      req.body,
      hostUrl,
      this.extractClientMeta(req),
    );

    this.setRefreshCookie(res, refreshToken);

    return res.status(201).json({
      status: "success",
      message: "Registration successful",
      data: {
        accessToken,
        user,
      },
    });
  }

  async login(req, res) {
    const { accessToken, refreshToken, user } = await this.authService.login(
      req.body,
      this.extractClientMeta(req),
    );

    this.setRefreshCookie(res, refreshToken);

    return res.status(200).json({
      status: "success",
      message: "Login successful",
      data: {
        accessToken,
        user,
      },
    });
  }

  async logout(req, res) {
    await this.authService.logout({
      userId: req.user?.userId,
      accessToken: req.user?.accessToken,
      refreshTokenFromCookie: req.cookies?.["refresh-token"],
    });

    this.clearRefreshCookie(res);

    return res.status(200).json({
      status: "success",
      message: "Logout successful",
    });
  }

  async logoutAll(req, res) {
    await this.authService.logoutAll({
      userId: req.user?.userId,
      accessToken: req.user?.accessToken,
    });

    this.clearRefreshCookie(res);

    return res.status(200).json({
      status: "success",
      message: "Logged out from all devices",
    });
  }

  async listSessions(req, res) {
    const sessions = await this.tokenService.listSessions(req.user.userId);
    return res.status(200).json({
      status: "success",
      data: sessions,
    });
  }

  async revokeSession(req, res) {
    await this.tokenService.revokeSession(
      req.user.userId,
      req.params.sessionId,
    );
    return res.status(200).json({
      status: "success",
      message: "Session revoked successfully",
    });
  }

  async refresh(req, res) {
    const tokenFromCookie = req.cookies?.["refresh-token"] || null;
    const { accessToken, refreshToken } = await this.tokenService.refreshToken(
      tokenFromCookie,
      this.extractClientMeta(req),
    );

    this.setRefreshCookie(res, refreshToken);

    return res.status(200).json({
      status: "success",
      message: "Access token refreshed successfully",
      data: {
        accessToken,
      },
    });
  }

  async confirmEmail(req, res) {
    await this.emailConfirmationService.confirmEmail(req.query?.token);

    return res.sendFile(
      path.join(__dirname, "../../public", "email-confirmation-success.html"),
    );
  }

  async requestPasswordReset(req, res) {
    const hostUrl = this.resolveHostUrl(req);
    await this.passwordResetService.requestPasswordReset(
      req.body?.email,
      hostUrl,
    );

    return res.status(200).json({
      status: "success",
      message: GENERIC_RESET_RESPONSE,
    });
  }

  async confirmPasswordReset(req, res) {
    await this.passwordResetService.confirmPasswordReset(req.body || {});
    return res.redirect("/password-reset-success.html");
  }
}

module.exports = AuthController;
