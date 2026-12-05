'use strict';

function createEnsureDeveloper(selectUserById) {
  return (req, res, next) => {
    const account = selectUserById.get(req.user.id);
    if (!account?.is_developer) {
      return res.status(403).json({ message: 'Доступ разрешён только защищённой учётной записи разработчика.' });
    }
    return next();
  };
}

module.exports = { createEnsureDeveloper };
