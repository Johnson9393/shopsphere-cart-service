const redis = require('redis');
const logger = require('../utils/logger');
const { createIamAuthToken } = require('./elasticache-iam');

const iamAuth = process.env.REDIS_IAM_AUTH === 'true' || process.env.REDIS_IAM_AUTH === '1';
const redisTlsEnabled = iamAuth || process.env.REDIS_TLS === 'true' || process.env.REDIS_TLS === '1';

let redisClient;
let refreshTimer;

async function applyIamToken() {
  const username = process.env.REDIS_USERNAME;
  const replicationGroupId = process.env.REDIS_REPLICATION_GROUP_ID;
  const region = process.env.AWS_REGION || 'us-east-1';

  if (!username || !replicationGroupId) {
    throw new Error('REDIS_USERNAME and REDIS_REPLICATION_GROUP_ID are required for ElastiCache IAM authentication');
  }

  redisClient.options.username = username;
  redisClient.options.password = await createIamAuthToken({ username, replicationGroupId, region });
}

const redisConfig = {
  socket: {
    host: process.env.REDIS_HOST || 'localhost',
    port: process.env.REDIS_PORT || 6379,
    connectTimeout: 10000,
    tls: redisTlsEnabled,
    reconnectStrategy: (retries) => {
      if (retries > 10) {
        logger.error('Redis max reconnection attempts reached');
        return new Error('Max reconnection attempts reached');
      }
      if (iamAuth) {
        applyIamToken().catch((error) => {
          logger.error('Failed to refresh the ElastiCache IAM token', { error: error.message });
        });
      }
      const delay = Math.max(iamAuth ? 1500 : 0, Math.min(retries * 100, 3000));
      logger.info(`Redis reconnecting in ${delay}ms...`);
      return delay;
    }
  }
};

if (!iamAuth && process.env.REDIS_PASSWORD) {
  redisConfig.password = process.env.REDIS_PASSWORD;
}

if (process.env.REDIS_DB) {
  redisConfig.database = parseInt(process.env.REDIS_DB, 10);
}

redisClient = redis.createClient(redisConfig);

redisClient.on('error', (err) => {
  logger.error('Redis Client Error', { error: err.message });
});

redisClient.on('connect', () => {
  logger.info('Redis Client Connected');
});

redisClient.on('ready', () => {
  logger.info('Redis Client Ready');
});

redisClient.on('reconnecting', () => {
  logger.warn('Redis Client Reconnecting');
});

const connectRedis = async () => {
  try {
    if (iamAuth) {
      await applyIamToken();
      refreshTimer = setInterval(() => {
        applyIamToken().catch((error) => {
          logger.error('Failed to refresh the ElastiCache IAM token', { error: error.message });
        });
      }, 10 * 60 * 1000);
      refreshTimer.unref();
    }
    await redisClient.connect();
    logger.info('Successfully connected to Redis');
  } catch (error) {
    logger.error('Failed to connect to Redis', { error: error.message });
    throw error;
  }
};

module.exports = { redisClient, connectRedis };
