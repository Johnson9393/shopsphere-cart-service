const { fromNodeProviderChain } = require('@aws-sdk/credential-providers');
const { SignatureV4 } = require('@smithy/signature-v4');
const { HttpRequest } = require('@smithy/protocol-http');
const { Hash } = require('@smithy/hash-node');
const { formatUrl } = require('@aws-sdk/util-format-url');

const TOKEN_TTL_SECONDS = 900;

async function createIamAuthToken({ username, replicationGroupId, region }) {
  const signer = new SignatureV4({
    credentials: fromNodeProviderChain(),
    region,
    service: 'elasticache',
    sha256: Hash.bind(null, 'sha256'),
  });

  const request = new HttpRequest({
    method: 'GET',
    protocol: 'https:',
    hostname: replicationGroupId,
    path: '/',
    query: {
      Action: 'connect',
      User: username,
    },
    headers: {
      host: replicationGroupId,
    },
  });

  const signed = await signer.presign(request, { expiresIn: TOKEN_TTL_SECONDS });
  return formatUrl(signed).replace(`${signed.protocol}//`, '');
}

module.exports = { createIamAuthToken, TOKEN_TTL_SECONDS };
