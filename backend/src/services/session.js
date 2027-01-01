const { createHash } = require('node:crypto');

module.exports = function sessionHash(request) {
  const value = request.headers.cookie?.match(/(?:^|; *)pc_session=([a-f0-9]{64})(?:;|$)/)?.[1] || '';
  return createHash('sha256').update(value).digest('hex');
};
