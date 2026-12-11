const { AuditLog } = require('../models/engagement');
const { clientIp } = require('./util');

// Best-effort append; an audit failure is logged but never breaks the request,
// except where callers await it explicitly inside money flows.
function actorFrom(req) {
  if (req?.adminUser) return { kind: 'admin', id: String(req.adminUser._id), label: req.adminUser.email };
  if (req?.institute) return { kind: 'institute', id: String(req.institute._id), label: req.institute.email };
  return { kind: 'system', id: '', label: 'system' };
}

async function audit(reqOrActor, action, { entity, institute, details } = {}) {
  const actor = reqOrActor?.kind ? reqOrActor : actorFrom(reqOrActor);
  try {
    await AuditLog.create({
      actor, action, entity, institute, details,
      ip: reqOrActor?.headers ? clientIp(reqOrActor) : undefined,
    });
  } catch (error) {
    console.error('[audit] write failed', action, error.message);
  }
}

module.exports = { audit, actorFrom };
