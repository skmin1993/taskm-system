const { PrismaClient } = require("@prisma/client");
const { validationResult } = require("express-validator");

const prisma = new PrismaClient();

// GET /api/tasks
const getTasks = async (req, res) => {
  const {
    page = 1,
    limit = 10,
    status,
    priority,
    search,
    sortBy = "created_at",
    order = "desc",
  } = req.query;

  const skip = (Number(page) - 1) * Number(limit);

  const where = {
    user_id: req.user.id,
    ...(status && { status }),
    ...(priority && { priority }),
    ...(search && {
      OR: [
        { title: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
      ],
    }),
  };

  const validSortFields = ["created_at", "updated_at", "due_date", "priority", "title"];
  const sortField = validSortFields.includes(sortBy) ? sortBy : "created_at";

  try {
    const [tasks, total] = await Promise.all([
      prisma.task.findMany({
        where,
        skip,
        take: Number(limit),
        orderBy: { [sortField]: order === "asc" ? "asc" : "desc" },
      }),
      prisma.task.count({ where }),
    ]);

    res.json({
      tasks,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.ceil(total / Number(limit)),
      },
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch tasks" });
  }
};

// POST /api/tasks
const createTask = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { title, description, status, priority, due_date } = req.body;

  try {
    const task = await prisma.task.create({
      data: {
        title,
        description,
        status,
        priority,
        due_date: due_date ? new Date(due_date) : null,
        user_id: req.user.id,
      },
    });
    res.status(201).json({ task });
  } catch (err) {
    res.status(500).json({ error: "Failed to create task" });
  }
};

// GET /api/tasks/:id
const getTask = async (req, res) => {
  try {
    const task = await prisma.task.findFirst({
      where: { id: req.params.id, user_id: req.user.id },
    });

    if (!task) return res.status(404).json({ error: "Task not found" });
    res.json({ task });
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch task" });
  }
};

// PATCH /api/tasks/:id
const updateTask = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const { title, description, status, priority, due_date } = req.body;

  try {
    const existing = await prisma.task.findFirst({
      where: { id: req.params.id, user_id: req.user.id },
    });
    if (!existing) return res.status(404).json({ error: "Task not found" });

    const task = await prisma.task.update({
      where: { id: req.params.id },
      data: {
        ...(title !== undefined && { title }),
        ...(description !== undefined && { description }),
        ...(status !== undefined && { status }),
        ...(priority !== undefined && { priority }),
        ...(due_date !== undefined && { due_date: due_date ? new Date(due_date) : null }),
      },
    });
    res.json({ task });
  } catch (err) {
    res.status(500).json({ error: "Failed to update task" });
  }
};

// DELETE /api/tasks/:id
const deleteTask = async (req, res) => {
  try {
    const existing = await prisma.task.findFirst({
      where: { id: req.params.id, user_id: req.user.id },
    });
    if (!existing) return res.status(404).json({ error: "Task not found" });

    await prisma.task.delete({ where: { id: req.params.id } });
    res.json({ message: "Task deleted successfully" });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete task" });
  }
};

module.exports = { getTasks, createTask, getTask, updateTask, deleteTask };
