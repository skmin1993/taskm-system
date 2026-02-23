const { Router } = require("express");
const { body } = require("express-validator");
const {
  getTasks,
  createTask,
  getTask,
  updateTask,
  deleteTask,
} = require("../controllers/task.controller");
const { authenticate } = require("../middleware/auth.middleware");

const router = Router();

// All task routes require authentication
router.use(authenticate);

router.get("/", getTasks);

router.post(
  "/",
  [
    body("title").trim().notEmpty().withMessage("Title is required"),
    body("description").trim().notEmpty().withMessage("Description is required"),
    body("status")
      .optional()
      .isIn(["todo", "in_progress", "done"])
      .withMessage("Invalid status"),
    body("priority")
      .optional()
      .isIn(["low", "medium", "high"])
      .withMessage("Invalid priority"),
    body("due_date").optional().isISO8601().withMessage("Invalid date format"),
  ],
  createTask
);

router.get("/:id", getTask);

router.patch(
  "/:id",
  [
    body("title").optional().trim().notEmpty().withMessage("Title cannot be empty"),
    body("status")
      .optional()
      .isIn(["todo", "in_progress", "done"])
      .withMessage("Invalid status"),
    body("priority")
      .optional()
      .isIn(["low", "medium", "high"])
      .withMessage("Invalid priority"),
    body("due_date").optional().isISO8601().withMessage("Invalid date format"),
  ],
  updateTask
);

router.delete("/:id", deleteTask);

module.exports = router;
