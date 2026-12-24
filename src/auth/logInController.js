const dbInitialization = require("../models/modelInit");
const {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
} = require("../utils/utility");
const bcrypt = require("bcryptjs");
const logger = require("../config/logger");

const handleLogIn = async (req, res) => {
  try {
    const { models } = await dbInitialization;
    const { User } = models;

    const email = req.body.email ? req.body.email.trim().toLowerCase() : null;
    const password = req.body.password;

    if (!email || !password) {
      return res.status(400).json({
        status: "error",
        message: "Email and password are required",
      });
    }

    const user = await User.findOne({ where: { email } });
    // Avoid account enumeration: return identical 401 response for missing user or bad password
    if (!user) {
      return res.status(401).json({
        status: "error",
        message: "Invalid credentials",
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({
        status: "error",
        message: "Invalid credentials",
      });
    }

    const accessToken = generateAccessToken(user.email, user.userId);
    const refreshToken = generateRefreshToken(user.email, user.userId);

    user.refreshToken = hashToken(refreshToken);
    await user.save();

    const isProduction = process.env.NODE_ENV === "production";
    res.cookie("refresh-token", refreshToken, {
      httpOnly: true,
      sameSite: isProduction ? "None" : "Lax",
      secure: isProduction,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.status(200).json({
      status: "success",
      message: "Login successful",
      data: {
        accessToken,
        user: {
          userId: user.userId,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          phone: user.phone,
        },
      },
    });
  } catch (error) {
    logger.error(
      { err: { name: error.name, message: error.message } },
      "Login error",
    );
    return res.status(500).json({
      status: "error",
      message: "An error occurred during login",
    });
  }
};

module.exports = handleLogIn;
