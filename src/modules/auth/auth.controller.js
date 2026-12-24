const path = require("path");
const asyncHandler = require("../../shared/utils/asyncHandler");

const GENERIC_RESET_RESPONSE =
  "If an account with that email exists, a password reset link has been sent.";

function setRefreshCookie(res, refreshToken) {
  const isProduction = process.env.NODE_ENV === "production";
  res.cookie("refresh-token", refreshToken, {
    httpOnly: true,
    sameSite: isProduction ? "None" : "Lax",
    secure: isProduction,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res) {
  const isProduction = process.env.NODE_ENV === "production";
  res.clearCookie("refresh-token", {
    httpOnly: true,
    sameSite: isProduction ? "None" : "Lax",
    secure: isProduction,
  });
}

class AuthController {
  constructor(authService) {
    this.authService = authService;

    this.register = asyncHandler(this.register.bind(this));
    this.login = asyncHandler(this.login.bind(this));
    this.logout = asyncHandler(this.logout.bind(this));
    this.refresh = asyncHandler(this.refresh.bind(this));
    this.confirmEmail = asyncHandler(this.confirmEmail.bind(this));
    this.requestPasswordReset = asyncHandler(this.requestPasswordReset.bind(this));
    this.confirmPasswordReset = asyncHandler(this.confirmPasswordReset.bind(this));
  }

  async register(req, res) {
    const hostUrl =
      process.env.APP_BASE_URL || `${req.protocol}://${req.get("host")}`;
    const { accessToken, refreshToken, user } = await this.authService.register(
      req.body,
      hostUrl,
    );

    setRefreshCookie(res, refreshToken);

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
    );

    setRefreshCookie(res, refreshToken);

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

    clearRefreshCookie(res);

    return res.status(200).json({
      status: "success",
      message: "Logout successful",
    });
  }

  async refresh(req, res) {
    const tokenFromCookie = req.cookies?.["refresh-token"] || null;
    const { accessToken, refreshToken } =
      await this.authService.refreshToken(tokenFromCookie);

    setRefreshCookie(res, refreshToken);

    return res.status(200).json({
      status: "success",
      message: "Access token refreshed successfully",
      data: {
        accessToken,
      },
    });
  }

  async confirmEmail(req, res) {
    await this.authService.confirmEmail(req.query?.token);

    return res.sendFile(
      path.join(__dirname, "../../public", "email-confirmation-success.html"),
    );
  }

  async requestPasswordReset(req, res) {
    const hostUrl =
      process.env.APP_BASE_URL || `${req.protocol}://${req.get("host")}`;
    await this.authService.requestPasswordReset(req.body?.email, hostUrl);

    return res.status(200).json({
      status: "success",
      message: GENERIC_RESET_RESPONSE,
    });
  }

  async confirmPasswordReset(req, res) {
    await this.authService.confirmPasswordReset(req.body || {});
    return res.redirect("/password-reset-success.html");
  }
}

module.exports = AuthController;
