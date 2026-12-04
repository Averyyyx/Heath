'use strict';

const MAX_PERMISSION_MASK = (1 << 11) - 1;

function register(context) {
  const {
    PERMISSIONS, app, assignRoleToMember, broadcastServerUpdate, db, deleteRole,
    ensureAuthenticated, ensurePermission, hasPermission, insertRole,
    listServerMembersSerialized, removeRoleFromMember, selectDefaultRole,
    selectMemberRoles, selectRoleById, selectRolesForServer, selectServerById,
    selectServerMember, updateRole
  } = context;

  function reject(statusCode, message) {
    const error = new Error(message);
    error.statusCode = statusCode;
    throw error;
  }

  function getAuthority(serverId, userId) {
    const server = selectServerById.get(serverId);
    if (!server) reject(404, 'Space not found.');
    const permissions = ensurePermission(serverId, userId, PERMISSIONS.MANAGE_ROLES);
    if (server.owner_id === userId || hasPermission(permissions, PERMISSIONS.ADMIN)) {
      return { admin: true, ceiling: Infinity };
    }
    const roles = selectMemberRoles.all(serverId, userId);
    const defaultRole = roles.length ? null : selectDefaultRole.get(serverId);
    const positions = roles.map((role) => Number(role.position)).filter(Number.isFinite);
    if (defaultRole && Number.isFinite(Number(defaultRole.position))) positions.push(Number(defaultRole.position));
    return { admin: false, ceiling: positions.length ? Math.max(...positions) : -Infinity };
  }

  function requireRoleBelow(role, authority) {
    if (!authority.admin && Number(role.position) >= authority.ceiling) {
      reject(403, 'You can only manage roles below your highest role.');
    }
  }

  function getMemberCeiling(serverId, memberId) {
    const roles = selectMemberRoles.all(serverId, memberId);
    if (roles.length) return Math.max(...roles.map((role) => Number(role.position)).filter(Number.isFinite));
    const fallback = selectDefaultRole.get(serverId);
    return fallback ? Number(fallback.position) : -Infinity;
  }

  function validateRoleInput(payload, currentRole = null) {
    const name = payload.name === undefined ? currentRole?.name : String(payload.name).trim();
    const color = payload.color === undefined ? currentRole?.color : String(payload.color);
    const permissions = payload.permissions === undefined ? currentRole?.permissions : Number(payload.permissions);
    const position = payload.position === undefined ? currentRole?.position : Number(payload.position);
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 32) {
      reject(400, 'Role name must be between 2 and 32 characters.');
    }
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) {
      reject(400, 'Role color must be a six-digit hex value.');
    }
    if (!Number.isSafeInteger(permissions) || permissions < 0 || (permissions & ~MAX_PERMISSION_MASK) !== 0) {
      reject(400, 'Role permissions contain invalid flags.');
    }
    if (!Number.isSafeInteger(position) || position < -1000 || position > 1000) {
      reject(400, 'Role position is invalid.');
    }
    return { name: name.trim(), color, permissions, position };
  }

  app.post('/api/servers/:serverId/roles', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId);
    if (!Number.isSafeInteger(serverId) || serverId <= 0) return res.status(400).json({ message: 'Invalid space id.' });
    try {
      const authority = getAuthority(serverId, req.user.id);
      const payload = validateRoleInput(req.body || {}, {
        name: 'Новая роль', color: '#8b5cf6', permissions: 0,
        position: authority.admin
          ? Math.max(1, Math.min(999, Math.max(0, ...selectRolesForServer.all(serverId).map((role) => Number(role.position)).filter(Number.isFinite)) - 1))
          : authority.ceiling - 1
      });
      if (!authority.admin && (payload.permissions & PERMISSIONS.ADMIN) === PERMISSIONS.ADMIN) {
        reject(403, 'Only a space owner or administrator can grant administrator permission.');
      }
      if (!authority.admin && payload.position >= authority.ceiling) {
        reject(403, 'A new role must be below your highest role.');
      }
      const result = insertRole.run(serverId, payload.name, payload.color, payload.position, payload.permissions, 0);
      broadcastServerUpdate(serverId);
      return res.status(201).json({ role: { id: result.lastInsertRowid, server_id: serverId, ...payload, is_default: false } });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message });
    }
  });

  app.put('/api/servers/:serverId/roles/:roleId', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId);
    const roleId = Number(req.params.roleId);
    if (!Number.isSafeInteger(serverId) || serverId <= 0 || !Number.isSafeInteger(roleId) || roleId <= 0) {
      return res.status(400).json({ message: 'Invalid identifiers.' });
    }
    const role = selectRoleById.get(roleId);
    if (!role || role.server_id !== serverId) return res.status(404).json({ message: 'Role not found.' });
    try {
      const authority = getAuthority(serverId, req.user.id);
      requireRoleBelow(role, authority);
      const payload = validateRoleInput(req.body || {}, role);
      if (!authority.admin && (payload.permissions & PERMISSIONS.ADMIN) === PERMISSIONS.ADMIN) {
        reject(403, 'Only a space owner or administrator can grant administrator permission.');
      }
      if (!authority.admin && payload.position >= authority.ceiling) {
        reject(403, 'A role cannot be moved to or above your highest role.');
      }
      updateRole.run(payload.name, payload.color, payload.position, payload.permissions, role.is_default ? 1 : 0, roleId);
      broadcastServerUpdate(serverId);
      return res.json({ role: { ...role, ...payload, is_default: Boolean(role.is_default) } });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message });
    }
  });

  app.delete('/api/servers/:serverId/roles/:roleId', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId);
    const roleId = Number(req.params.roleId);
    if (!Number.isSafeInteger(serverId) || serverId <= 0 || !Number.isSafeInteger(roleId) || roleId <= 0) {
      return res.status(400).json({ message: 'Invalid identifiers.' });
    }
    const role = selectRoleById.get(roleId);
    if (!role || role.server_id !== serverId) return res.status(404).json({ message: 'Role not found.' });
    if (role.is_default) return res.status(400).json({ message: 'The default role cannot be deleted.' });
    try {
      const authority = getAuthority(serverId, req.user.id);
      requireRoleBelow(role, authority);
      db.transaction(() => {
        db.prepare('DELETE FROM server_member_roles WHERE server_id = ? AND role_id = ?').run(serverId, roleId);
        db.prepare("DELETE FROM channel_permission_overrides WHERE target_type = 'role' AND target_id = ?").run(roleId);
        deleteRole.run(roleId, serverId);
      })();
      broadcastServerUpdate(serverId);
      return res.json({ deleted: true, roleId });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message });
    }
  });

  app.post('/api/servers/:serverId/members/:memberId/roles', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId);
    const memberId = Number(req.params.memberId);
    const roleId = Number(req.body?.roleId);
    const action = req.body?.action;
    if (!Number.isSafeInteger(serverId) || serverId <= 0 || !Number.isSafeInteger(memberId) || memberId <= 0
      || !Number.isSafeInteger(roleId) || roleId <= 0 || !['assign', 'remove'].includes(action)) {
      return res.status(400).json({ message: 'Invalid role assignment payload.' });
    }
    const role = selectRoleById.get(roleId);
    if (!role || role.server_id !== serverId) return res.status(404).json({ message: 'Role not found.' });
    const targetMember = selectServerMember.get(serverId, memberId);
    if (!targetMember) return res.status(404).json({ message: 'Member not found.' });
    try {
      const authority = getAuthority(serverId, req.user.id);
      requireRoleBelow(role, authority);
      const server = selectServerById.get(serverId);
      if (!authority.admin && (server.owner_id === memberId || getMemberCeiling(serverId, memberId) >= authority.ceiling)) {
        reject(403, 'You cannot change roles for a member at or above your role.');
      }
      if (action === 'assign') assignRoleToMember.run(serverId, roleId, memberId);
      else removeRoleFromMember.run(serverId, roleId, memberId);
      broadcastServerUpdate(serverId);
      return res.json({ members: listServerMembersSerialized(serverId) });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message });
    }
  });
}

module.exports = { register };
