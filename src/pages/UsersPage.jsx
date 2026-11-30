import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Users } from "lucide-react";
import { apiRequest } from "../api.js";
import { formatDateTime } from "../format.js";
import { Card, EmptyState } from "../components/ui.jsx";

export function initials(name = "") {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

export default function UsersPage({ currentUser, openUserForm, refreshKey }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setUsers(await apiRequest("/api/users"));
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  return (
    <div className="page">
      {error && <div className="alert alert-error">{error}</div>}
      <Card padded={false}>
        {users.length === 0 ? (
          <EmptyState icon={Users} title={loading ? "Loading users…" : "No users"} />
        ) : (
          <div className="table-wrap">
            <table className="table table-responsive">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last sign-in</th>
                  <th className="actions"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className={user.active ? "" : "row-inactive"}>
                    <td data-label="Item">
                      <div className="user-cell">
                        <span className="avatar">{initials(user.name)}</span>
                        <div className="cell-item">
                          <strong>
                            {user.name}
                            {user.id === currentUser.id && <span className="badge badge-neutral">You</span>}
                          </strong>
                          <span>@{user.username}</span>
                        </div>
                      </div>
                    </td>
                    <td data-label="Role">
                      <span className={`badge ${user.role === "ADMIN" ? "type-outgoing" : "badge-neutral"}`}>
                        {user.role === "ADMIN" ? "Admin" : "Staff"}
                      </span>
                    </td>
                    <td data-label="Status">
                      <span className={`badge ${user.active ? "status-completed" : "status-cancelled"}`}>
                        {user.active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td data-label="Last sign-in" className="muted">
                      {user.last_login_at ? formatDateTime(user.last_login_at) : "Never"}
                    </td>
                    <td className="actions">
                      <button className="btn btn-sm btn-secondary" onClick={() => openUserForm(user)}>
                        <Pencil size={14} /> Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {users.length > 0 && (
          <div className="card-foot">
            {users.filter((u) => u.active).length} active of {users.length} users · Staff can manage stock
            and movements; only admins can delete items and manage users.
          </div>
        )}
      </Card>
      {!loading && users.length === 1 && (
        <EmptyState
          icon={Plus}
          title="Add your team"
          message="Give each person their own account so Movement History shows who did what."
          action={
            <button className="btn btn-primary" onClick={() => openUserForm()}>
              <Plus size={16} /> Add user
            </button>
          }
        />
      )}
    </div>
  );
}
