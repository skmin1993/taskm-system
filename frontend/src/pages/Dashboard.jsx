import { useState, useEffect, useCallback } from "react";
import api from "../api/axios";
import TaskCard from "../components/TaskCard";
import TaskForm from "../components/TaskForm";

const STATS_CONFIG = [
  { label: "Total", key: "total", color: "text-blue-600", bg: "bg-blue-50" },
  { label: "Todo", key: "todo", color: "text-yellow-600", bg: "bg-yellow-50" },
  { label: "In Progress", key: "in_progress", color: "text-blue-600", bg: "bg-blue-50" },
  { label: "Done", key: "done", color: "text-green-600", bg: "bg-green-50" },
];

const Dashboard = () => {
  const [tasks, setTasks] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, totalPages: 1 });
  const [stats, setStats] = useState({ total: 0, todo: 0, in_progress: 0, done: 0 });
  const [loading, setLoading] = useState(true);
  const [formLoading, setFormLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [filters, setFilters] = useState({ status: "", priority: "", search: "" });
  const [page, setPage] = useState(1);

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, limit: 9, ...filters };
      Object.keys(params).forEach((k) => !params[k] && delete params[k]);
      const res = await api.get("/tasks", { params });
      setTasks(res.data.tasks);
      setPagination(res.data.pagination);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [page, filters]);

  const fetchStats = useCallback(async () => {
    try {
      const [all, todo, inProgress, done] = await Promise.all([
        api.get("/tasks", { params: { limit: 1 } }),
        api.get("/tasks", { params: { status: "todo", limit: 1 } }),
        api.get("/tasks", { params: { status: "in_progress", limit: 1 } }),
        api.get("/tasks", { params: { status: "done", limit: 1 } }),
      ]);
      setStats({
        total: all.data.pagination.total,
        todo: todo.data.pagination.total,
        in_progress: inProgress.data.pagination.total,
        done: done.data.pagination.total,
      });
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const handleCreate = async (data) => {
    setFormLoading(true);
    try {
      await api.post("/tasks", data);
      setShowForm(false);
      fetchTasks();
      fetchStats();
    } catch (err) {
      alert(err.response?.data?.errors?.[0]?.msg || "Failed to create task");
    } finally {
      setFormLoading(false);
    }
  };

  const handleUpdate = async (data) => {
    setFormLoading(true);
    try {
      await api.patch(`/tasks/${editingTask.id}`, data);
      setEditingTask(null);
      fetchTasks();
      fetchStats();
    } catch (err) {
      alert(err.response?.data?.errors?.[0]?.msg || "Failed to update task");
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm("Delete this task?")) return;
    try {
      await api.delete(`/tasks/${id}`);
      fetchTasks();
      fetchStats();
    } catch (err) {
      alert("Failed to delete task");
    }
  };

  const handleStatusChange = async (id, status) => {
    try {
      await api.patch(`/tasks/${id}`, { status });
      fetchTasks();
      fetchStats();
    } catch (err) {
      alert("Failed to update status");
    }
  };

  const handleFilterChange = (e) => {
    setFilters({ ...filters, [e.target.name]: e.target.value });
    setPage(1);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        {STATS_CONFIG.map(({ label, key, color, bg }) => (
          <div key={key} className={`card p-4 ${bg}`}>
            <p className="text-xs text-gray-500 font-medium">{label}</p>
            <p className={`text-3xl font-bold mt-1 ${color}`}>{stats[key]}</p>
          </div>
        ))}
      </div>

      {/* Header + Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <h2 className="text-xl font-bold text-gray-900">My Tasks</h2>
        <button
          onClick={() => { setShowForm(true); setEditingTask(null); }}
          className="btn-primary"
        >
          + New Task
        </button>
      </div>

      <div className="flex flex-wrap gap-3 mb-6">
        <input
          name="search"
          value={filters.search}
          onChange={handleFilterChange}
          placeholder="Search tasks..."
          className="input max-w-xs"
        />
        <select name="status" value={filters.status} onChange={handleFilterChange} className="input w-40">
          <option value="">All Statuses</option>
          <option value="todo">Todo</option>
          <option value="in_progress">In Progress</option>
          <option value="done">Done</option>
        </select>
        <select name="priority" value={filters.priority} onChange={handleFilterChange} className="input w-40">
          <option value="">All Priorities</option>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
      </div>

      {/* Task Grid */}
      {loading ? (
        <div className="flex justify-center py-20">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600" />
        </div>
      ) : tasks.length === 0 ? (
        <div className="text-center py-20 text-gray-400">
          <p className="text-lg font-medium">No tasks found</p>
          <p className="text-sm mt-1">Create your first task to get started</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              onEdit={(t) => { setEditingTask(t); setShowForm(false); }}
              onDelete={handleDelete}
              onStatusChange={handleStatusChange}
            />
          ))}
        </div>
      )}

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="flex justify-center items-center gap-2 mt-8">
          <button
            onClick={() => setPage((p) => p - 1)}
            disabled={page === 1}
            className="btn-secondary"
          >
            Previous
          </button>
          <span className="text-sm text-gray-600">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={page === pagination.totalPages}
            className="btn-secondary"
          >
            Next
          </button>
        </div>
      )}

      {/* Modal */}
      {(showForm || editingTask) && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
          <div className="card p-6 w-full max-w-md">
            <h3 className="text-lg font-bold text-gray-900 mb-4">
              {editingTask ? "Edit Task" : "New Task"}
            </h3>
            <TaskForm
              task={editingTask}
              onSubmit={editingTask ? handleUpdate : handleCreate}
              onCancel={() => { setShowForm(false); setEditingTask(null); }}
              loading={formLoading}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
