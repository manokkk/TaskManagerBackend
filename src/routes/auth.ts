import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../prisma";
import {
  AuthenticatedRequest,
  getJwtSecret,
  requireAuth,
} from "../middleware/auth";

const router = Router();

// POST /api/auth/register — Register new Commander
router.post("/register", async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password, username } = req.body;

    if (!email || typeof email !== "string" || !email.includes("@")) {
      res.status(400).json({ error: "Please provide a valid cosmic email address." });
      return;
    }

    if (!password || typeof password !== "string" || password.length < 6) {
      res.status(400).json({ error: "Password cipher must be at least 6 characters." });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername =
      typeof username === "string" && username.trim()
        ? username.trim()
        : cleanEmail.split("@")[0];

    // Check if user already exists in Supabase
    const existing = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (existing) {
      res.status(409).json({ error: "A Commander with this email already exists." });
      return;
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user record directly in Supabase
    const user = await prisma.user.create({
      data: {
        email: cleanEmail,
        password: hashedPassword,
        username: cleanUsername,
        totalExp: 0,
      },
      select: {
        id: true,
        email: true,
        username: true,
        totalExp: true,
        createdAt: true,
      },
    });

    // Generate JWT token (valid for 7 days)
    const token = jwt.sign(
      { userId: user.id, email: user.email },
      getJwtSecret(),
      { expiresIn: "7d" }
    );

    res.status(201).json({
      message: "Commander successfully registered in the Supabase galaxy registry!",
      user,
      token,
    });
  } catch (error) {
    console.error("Error registering user in Supabase:", error);
    res.status(500).json({ error: "Database registration failed. Please try again." });
  }
});

// POST /api/auth/login — Authenticate Commander
router.post("/login", async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      res.status(400).json({ error: "Email and password are required." });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();

    // Query user directly from Supabase
    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (!user) {
      res.status(401).json({ error: "Invalid credentials. Commander not found." });
      return;
    }

    // Verify password cipher
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      res.status(401).json({ error: "Invalid password cipher." });
      return;
    }

    // Generate JWT token (valid for 7 days)
    const token = jwt.sign(
      { userId: user.id, email: user.email },
      getJwtSecret(),
      { expiresIn: "7d" }
    );

    res.json({
      message: "Command deck access granted!",
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        totalExp: user.totalExp,
        createdAt: user.createdAt,
      },
      token,
    });
  } catch (error) {
    console.error("Error logging in via Supabase:", error);
    res.status(500).json({ error: "Database login failed. Please try again." });
  }
});

// GET /api/auth/me — Retrieve current Commander profile from Supabase
router.get(
  "/me",
  requireAuth,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.userId! },
        select: {
          id: true,
          email: true,
          username: true,
          totalExp: true,
          createdAt: true,
        },
      });

      if (!user) {
        res.status(404).json({ error: "Commander profile not found in Supabase." });
        return;
      }

      res.json({ user });
    } catch {
      res.status(500).json({ error: "Failed to load Commander profile." });
    }
  }
);

// PUT /api/auth/password — Update authenticated Commander's password
router.put(
  "/password",
  requireAuth,
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const { currentPassword, newPassword } = req.body;

      if (
        !currentPassword ||
        typeof currentPassword !== "string" ||
        !newPassword ||
        typeof newPassword !== "string"
      ) {
        res.status(400).json({
          error: "Current password and new password are required.",
        });
        return;
      }

      if (newPassword.length < 6) {
        res.status(400).json({
          error: "New password must be at least 6 characters.",
        });
        return;
      }

      if (newPassword === currentPassword) {
        res.status(400).json({
          error: "New password must be different from your current password.",
        });
        return;
      }

      const user = await prisma.user.findUnique({
        where: { id: req.userId! },
      });

      if (!user) {
        res.status(404).json({ error: "Account not found." });
        return;
      }

      const valid = await bcrypt.compare(currentPassword, user.password);
      if (!valid) {
        res.status(401).json({ error: "Current password is incorrect." });
        return;
      }

      const hashedPassword = await bcrypt.hash(newPassword, 10);

      await prisma.user.update({
        where: { id: user.id },
        data: { password: hashedPassword },
      });

      res.json({ message: "Password updated successfully." });
    } catch (error) {
      console.error("Error updating password:", error);
      res.status(500).json({
        error: "Failed to update password. Please try again.",
      });
    }
  }
);

export default router;

