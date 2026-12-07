'use strict';

const { recordServerAuditEvent } = require('./server-audit');

const MAX_PERMISSION_MASK = (1 << 11) - 1;

function createRoleHelpers(context) {
  const {
    PERMISSIONS, ensurePermission, hasPermission, selectDefaultRole, selectMemberRoles, selectServerById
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
    if (Number(server.owner_id) === Number(userId) || hasPermission(permissions, PERMISSIONS.ADMIN)) {
      return { server, permissions, admin: true, ceiling: Infinity };
    }
    const roles = selectMemberRoles.all(serverId, userId);
    const defaultRole = roles.length ? null : selectDefaultRole.get(serverId);
    const positions = roles.map((role) => Number(role.position)).filter(Number.isFinite);
    if (defaultRole && Number.isFinite(Number(defaultRole.position))) positions.push(Number(defaultRole.position));
    return { server, permissions, admin: false, ceiling: positions.length ? Math.max(...positions) : -Infinity };
  }

  function requireGrantablePermissions(permissions, authority, existingPermissions = 0) {
    const newlyGranted = permissions & ~existingPermissions;
    if (!authority.admin && (newlyGranted & ~authority.permissions) !== 0) {
      reject(403, 'You cannot grant permissions you do not have.');
    }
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
    const name = payload.name === undefined ? currentRole?.name : payload.name;
    const color = payload.color === undefined ? currentRole?.color : payload.color;
    const permissions = payload.permissions === undefined ? currentRole?.permissions : payload.permissions;
    const position = payload.position === undefined ? currentRole?.position : payload.position;
    const gradient_color = payload.gradient_color === undefined ? (currentRole?.gradient_color || '') : payload.gradient_color;
    const animation = payload.animation === undefined ? (currentRole?.animation || 'none') : payload.animation;
    const font_family = payload.font_family === undefined ? (currentRole?.font_family || 'default') : payload.font_family;
    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 32) reject(400, 'Role name must be between 2 and 32 characters.');
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) reject(400, 'Role color must be a six-digit hex value.');
    if (!Number.isSafeInteger(permissions) || permissions < 0 || (permissions & ~MAX_PERMISSION_MASK) !== 0) reject(400, 'Role permissions contain invalid flags.');
    if (!Number.isSafeInteger(position) || position < -1000 || position > 1000) reject(400, 'Role position is invalid.');
    if (typeof gradient_color !== 'string' || (gradient_color !== '' && !/^#[0-9a-f]{6}$/i.test(gradient_color))) reject(400, 'Role gradient color must be empty or a six-digit hex value.');
    if (!['none', 'shimmer', 'pulse'].includes(animation)) reject(400, 'Role animation is invalid.');
    if (!['default', 'serif', 'mono'].includes(font_family)) reject(400, 'Role font is invalid.');
    return { name: name.trim(), color, gradient_color, animation, font_family, permissions, position };
  }

  return { reject, getAuthority, requireRoleBelow, requireGrantablePermissions, getMemberCeiling, validateRoleInput };
}

function registerCreateRoleRoute(context, helpers) {
  const { PERMISSIONS, app, db, ensureAuthenticated, insertRole, selectRolesForServer, broadcastServerUpdate, selectActiveSubscription = { get: () => null } } = context;
  const { getAuthority, reject, requireGrantablePermissions, validateRoleInput } = helpers;
  app.post('/api/servers/:serverId/roles', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId);
    if (!Number.isSafeInteger(serverId) || serverId <= 0) return res.status(400).json({ message: 'Invalid space id.' });
    try {
      const authority = getAuthority(serverId, req.user.id);
      const positions = selectRolesForServer.all(serverId).map((role) => Number(role.position)).filter(Number.isFinite);
      const defaultPosition = authority.admin ? Math.max(1, Math.min(999, Math.max(0, ...positions) - 1)) : authority.ceiling - 1;
      const payload = validateRoleInput(req.body || {}, {
        name: 'Новая роль', color: '#D97757', gradient_color: '', animation: 'none', font_family: 'default', permissions: 0, position: defaultPosition
      });
      if (!authority.admin && (payload.permissions & PERMISSIONS.ADMIN) === PERMISSIONS.ADMIN) {
        reject(403, 'Only a space owner or administrator can grant administrator permission.');
      }
      requireGrantablePermissions(payload.permissions, authority);
      if ((payload.gradient_color !== '' || payload.animation !== 'none' || payload.font_family !== 'default') && !selectActiveSubscription.get(req.user.id)) reject(403, 'Hearth Plus is required to customize role styles.');
      if (!authority.admin && payload.position >= authority.ceiling) reject(403, 'A new role must be below your highest role.');
      const result = insertRole.run(serverId, payload.name, payload.color, payload.gradient_color, payload.animation, payload.font_family, payload.position, payload.permissions, 0);
      recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: 'server.role.created', targetType: 'role', targetId: Number(result.lastInsertRowid), details: { name: payload.name } });
      broadcastServerUpdate(serverId);
      return res.status(201).json({ role: { id: result.lastInsertRowid, server_id: serverId, ...payload, is_default: false } });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message });
    }
  });
}

function registerUpdateRoleRoute(context, helpers) {
  const { PERMISSIONS, app, db, ensureAuthenticated, selectRoleById, updateRole, broadcastServerUpdate, selectActiveSubscription = { get: () => null } } = context;
  const { getAuthority, reject, requireRoleBelow, requireGrantablePermissions, validateRoleInput } = helpers;
  app.put('/api/servers/:serverId/roles/:roleId', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId), roleId = Number(req.params.roleId);
    if (!Number.isSafeInteger(serverId) || serverId <= 0 || !Number.isSafeInteger(roleId) || roleId <= 0) return res.status(400).json({ message: 'Invalid identifiers.' });
    const role = selectRoleById.get(roleId);
    if (!role || Number(role.server_id) !== serverId) return res.status(404).json({ message: 'Role not found.' });
    try {
      const authority = getAuthority(serverId, req.user.id);
      requireRoleBelow(role, authority);
      const payload = validateRoleInput(req.body || {}, role);
      if (!authority.admin && (payload.permissions & PERMISSIONS.ADMIN) === PERMISSIONS.ADMIN) reject(403, 'Only a space owner or administrator can grant administrator permission.');
      requireGrantablePermissions(payload.permissions, authority, Number(role.permissions) || 0);
      const styleChanged = payload.gradient_color !== (role.gradient_color || '') || payload.animation !== (role.animation || 'none') || payload.font_family !== (role.font_family || 'default');
      if (styleChanged && !selectActiveSubscription.get(req.user.id)) reject(403, 'Hearth Plus is required to customize role styles.');
      if (!authority.admin && payload.position >= authority.ceiling) reject(403, 'A role cannot be moved to or above your highest role.');
      updateRole.run(payload.name, payload.color, payload.gradient_color, payload.animation, payload.font_family, payload.position, payload.permissions, role.is_default ? 1 : 0, roleId);
      recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: 'server.role.updated', targetType: 'role', targetId: roleId, details: { name: payload.name, changedFields: Object.keys(req.body || {}) } });
      broadcastServerUpdate(serverId);
      return res.json({ role: { ...role, ...payload, is_default: Boolean(role.is_default) } });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message });
    }
  });
}

function registerDeleteRoleRoute(context, helpers) {
  const { app, db, deleteRole, ensureAuthenticated, selectRoleById, broadcastServerUpdate } = context;
  const { getAuthority, requireRoleBelow } = helpers;
  app.delete('/api/servers/:serverId/roles/:roleId', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId), roleId = Number(req.params.roleId);
    if (!Number.isSafeInteger(serverId) || serverId <= 0 || !Number.isSafeInteger(roleId) || roleId <= 0) return res.status(400).json({ message: 'Invalid identifiers.' });
    const role = selectRoleById.get(roleId);
    if (!role || Number(role.server_id) !== serverId) return res.status(404).json({ message: 'Role not found.' });
    if (role.is_default) return res.status(400).json({ message: 'The default role cannot be deleted.' });
    try {
      const authority = getAuthority(serverId, req.user.id);
      requireRoleBelow(role, authority);
      db.transaction(() => {
        db.prepare('DELETE FROM server_member_roles WHERE server_id = ? AND role_id = ?').run(serverId, roleId);
        db.prepare("DELETE FROM channel_permission_overrides WHERE target_type = 'role' AND target_id = ?").run(roleId);
        deleteRole.run(roleId, serverId);
      })();
      recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: 'server.role.deleted', targetType: 'role', targetId: roleId, details: { name: role.name } });
      broadcastServerUpdate(serverId);
      return res.json({ deleted: true, roleId });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message });
    }
  });
}

function registerMemberRoleRoute(context, helpers) {
  const {
    app, assignRoleToMember, db, ensureAuthenticated, listServerMembersSerialized, removeRoleFromMember,
    selectRoleById, selectServerById, selectServerMember, broadcastServerUpdate
  } = context;
  const { getAuthority, getMemberCeiling, reject, requireGrantablePermissions, requireRoleBelow } = helpers;
  app.post('/api/servers/:serverId/members/:memberId/roles', ensureAuthenticated, (req, res) => {
    const serverId = Number(req.params.serverId), memberId = Number(req.params.memberId), roleId = Number(req.body?.roleId);
    const action = req.body?.action;
    if (!Number.isSafeInteger(serverId) || serverId <= 0 || !Number.isSafeInteger(memberId) || memberId <= 0
      || !Number.isSafeInteger(roleId) || roleId <= 0 || !['assign', 'remove'].includes(action)) {
      return res.status(400).json({ message: 'Invalid role assignment payload.' });
    }
    const role = selectRoleById.get(roleId);
    if (!role || role.server_id !== serverId) return res.status(404).json({ message: 'Role not found.' });
    if (role.is_default) return res.status(400).json({ message: 'The default role is managed automatically.' });
    if (!selectServerMember.get(serverId, memberId)) return res.status(404).json({ message: 'Member not found.' });
    try {
      const authority = getAuthority(serverId, req.user.id);
      requireRoleBelow(role, authority);
      const server = selectServerById.get(serverId);
      if (!authority.admin && (Number(server.owner_id) === memberId || getMemberCeiling(serverId, memberId) >= authority.ceiling)) {
        reject(403, 'You cannot change roles for a member at or above your role.');
      }
      if (action === 'assign') {
        requireGrantablePermissions(Number(role.permissions) || 0, authority);
        assignRoleToMember.run(serverId, roleId, memberId);
      } else {
        removeRoleFromMember.run(serverId, roleId, memberId);
      }
      recordServerAuditEvent(db, { serverId, actorId: req.user.id, action: action === 'assign' ? 'server.member.role.assigned' : 'server.member.role.removed', targetType: 'user', targetId: memberId, details: { roleId, roleName: role.name } });
      broadcastServerUpdate(serverId);
      return res.json({ members: listServerMembersSerialized(serverId) });
    } catch (error) {
      return res.status(error.statusCode || 500).json({ message: error.message });
    }
  });
}

function register(context) {
  const helpers = createRoleHelpers(context);
  registerCreateRoleRoute(context, helpers);
  registerUpdateRoleRoute(context, helpers);
  registerDeleteRoleRoute(context, helpers);
  registerMemberRoleRoute(context, helpers);
}

module.exports = { register };
