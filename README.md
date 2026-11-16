# Cart service



![Traffic from DNS to the pod](docs/traffic.svg)

![Infrastructure availability, scale, and failure](docs/platform.svg)

![DevSecOps pipeline](docs/pipeline.svg)


This service listens on port 8003. The cart is in Redis. There is no SQL migration. A cart change is a new image only.

## How to verify this service

1. Open a pull request. Gitleaks, tests, Helm lint, SonarQube, the repository scan, and the image scan must be green. The image is not pushed.
2. Merge to `main`. The pipeline scans again, writes the SBOM, pushes `shopsphere-cart-service`, signs it, and updates only `values/dev.yaml`.
3. In Argo CD at `https://argocd.dev.infralabx.space`, the dev application syncs. After Argo syncs, the cart pods are Ready and Redis still answers from the secret `shopsphere/<env>/cart-service`.
4. QA, UAT, pre-prod, and prod move only by a pull request in shopsphere-gitops. Prod still needs a person to press Sync.

Account numbers in these pictures are masked. Non-prod ends in 7726. Prod ends in 6823. Management ends in 5105.

Every environment in both accounts has the same shape. ECR images and the private image bucket are copied to `us-west-1` as well as across accounts. The database password, the queue password, and the JWT are created by a Lambda in that account and stored in Secrets Manager. Terraform keeps the secret name. External Secrets mounts the value into the pod. Redis uses IAM authentication: the cart pod signs a 15-minute token and no Redis password is stored. The Lambda rotates those passwords every 7 days. The shop does not accept file uploads, so there is no virus-scanning function.

The cart service holds the shopper's current cart in Redis. It is a Node.js service and listens on port 8003. The cart expires after seven days.


## Platform path

This is the path from DNS to the pod. The service below is one hop on it.

```mermaid
flowchart TD
  browser[Browser] --> dns[Route 53 shop.env.infralabx.space]
  dns --> cf[CloudFront]
  cf -->|/images/*| s3[Private S3]
  cf -->|/api/*| alb[ALB]
  alb --> ing[Ingress]
  ing --> gw[api-gateway]
  gw --> svc[This service]
  svc --> data[Aurora Redis or Amazon MQ]
```

The platform is highly available in two Availability Zones: two nodes, two pod replicas spread across zones, a PodDisruptionBudget, and a Horizontal Pod Autoscaler up to six replicas. Aurora has a writer and a reader behind RDS Proxy. Pre-prod and prod also replicate Aurora to `us-west-1`. Account numbers in docs are masked. Non-prod ends in `7726`. Prod ends in `6823`. Management ends in `5105`.


## Where it sits

```mermaid
flowchart LR
  browser[Browser] --> gw[api-gateway]
  gw -->|/api/cart| cart[cart-service:8003]
  cart --> redis[ElastiCache Redis]
  cart --> product[product-service]
```

1. The browser calls `/api/cart` with the JWT from the user service.
2. The gateway rewrites the path to `/api/v1/cart` and proxies to port 8003.
3. The service checks the token, checks the product, and stores the cart in the environment's Redis.
4. Redis is Multi-AZ. It is not part of the Aurora Global Database, so a regional failover rebuilds it empty.

## How this service is released

The service repository holds the code, the Dockerfile, and the Helm chart. GitHub Actions is CI only.

1. A pull request runs Gitleaks, tests, Helm lint, a Trivy scan of the repository, and an image build. Trivy scans that image. The image is not pushed.
2. A merge to `main` repeats the image scan, writes a CycloneDX SBOM, pushes one tag, and signs it with Cosign to the dev ECR repository `dev-shopsphere-cart-service`.
3. The same workflow updates only `cart-service/values/dev.yaml` in [shopsphere-gitops](https://github.com/Johnson9393/shopsphere-gitops). The write uses a short-lived GitHub App token.
4. Argo CD in the dev cluster sees the new tag and syncs. QA, UAT, pre-prod, and prod do not change until a pull request in the GitOps repository copies that tag into the value file for that environment.
5. `@Johnson9393/qa-team` owns the QA and UAT value files. `@Johnson9393/release-team` owns pre-prod and prod. Prod does not sync itself. A person presses Sync in Argo CD.

The chart runs at least two replicas, spreads them across Availability Zones, keeps one pod available during a voluntary disruption, and scales up to six replicas when CPU stays above 70 percent.

Dev, QA, and UAT pull from the non-prod account registry. Pre-prod and prod value files name the registry in the prod account. The platform repository is [shopsphere-infra](https://github.com/Johnson9393/shopsphere-infra).

## Service reference

A RESTful API service for shopping cart management built with Node.js, Express, and Redis.

## Features

- Add items to cart with product validation
- Update item quantities
- Remove items from cart
- Get cart details with product information
- Clear entire cart
- Redis-based storage for high performance
- Automatic cart expiry (7 days)
- Stock availability checking
- Integration with Product Service
- JWT authentication
- Structured JSON logging

## Technology Stack

- **Runtime**: Node.js 18+
- **Framework**: Express.js
- **Database**: Redis 7
- **HTTP Client**: Axios
- **Authentication**: JWT
- **Logging**: Winston

## API Endpoints

### Health Check
- `GET /health` - Service health check

### Cart Management (All routes require authentication)

#### Get Cart
```
GET /api/v1/cart
Headers:
  Authorization: Bearer {token}

Response:
{
  "items": [
    {
      "productId": 1,
      "name": "Product Name",
      "price": 99.99,
      "quantity": 2,
      "imageUrl": "https://..."
    }
  ],
  "total": 199.98,
  "itemCount": 2
}
```

#### Add Item to Cart
```
POST /api/v1/cart/items
Headers:
  Authorization: Bearer {token}
Body:
{
  "productId": 1,
  "quantity": 2
}

Response:
{
  "message": "Item added to cart",
  "items": [...],
  "total": 199.98,
  "itemCount": 2
}
```

#### Update Item Quantity
```
PUT /api/v1/cart/items/:productId
Headers:
  Authorization: Bearer {token}
Body:
{
  "quantity": 3
}

Response:
{
  "message": "Cart updated",
  "items": [...],
  "total": 299.97,
  "itemCount": 3
}
```

#### Remove Item from Cart
```
DELETE /api/v1/cart/items/:productId
Headers:
  Authorization: Bearer {token}

Response:
{
  "message": "Item removed from cart",
  "items": [...],
  "total": 0,
  "itemCount": 0
}
```

#### Clear Cart
```
DELETE /api/v1/cart
Headers:
  Authorization: Bearer {token}

Response:
{
  "message": "Cart cleared",
  "items": [],
  "total": 0,
  "itemCount": 0
}
```

## Environment Variables

Create a `.env` file in the service root:

```env
# Server
PORT=8003
NODE_ENV=development

# Redis. Leave REDIS_IAM_AUTH unset for local Redis.
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=0
# REDIS_IAM_AUTH=true
# REDIS_USERNAME=dev-shopsphere-cart
# REDIS_REPLICATION_GROUP_ID=dev-shopsphere
# AWS_REGION=us-east-1

# Product Service
PRODUCT_SERVICE_URL=http://localhost:8001

# JWT
JWT_SECRET=your-super-secret-jwt-key-change-this-in-production

# Logging
LOG_LEVEL=info
```

## Local Development Setup

### Prerequisites
- Node.js 18 or higher
- Redis 7 or higher
- Product Service running on port 8001
- npm or yarn

### Installation

1. **Navigate to the service directory**
```bash
cd services/cart-service
```

2. **Install dependencies**
```bash
npm install
```

3. **Setup Redis**
```bash
# Install Redis (macOS)
brew install redis

# Start Redis
redis-server

# Or using Docker
docker run -d -p 6379:6379 redis:7-alpine
```

4. **Configure environment variables**
```bash
cp .env.example .env
# Edit .env with your configuration
```

5. **Run the service**
```bash
# Development mode with auto-reload
npm run dev

# Production mode
npm start
```

The service will start on `http://localhost:8003`

### Running with Docker

```bash
# Build image
docker build -t cart-service .

# Run container
docker run -p 8003:8003 \
  -e REDIS_HOST=host.docker.internal \
  -e PRODUCT_SERVICE_URL=http://host.docker.internal:8001 \
  -e JWT_SECRET=your-jwt-secret \
  cart-service
```

## Data Structure

### Redis Cart Storage

Carts are stored in Redis with the following structure:

**Key Format**: `cart:{userId}`

**Value (JSON)**:
```json
{
  "items": [
    {
      "productId": 1,
      "name": "Product Name",
      "price": 99.99,
      "quantity": 2,
      "imageUrl": "https://example.com/image.jpg"
    }
  ]
}
```

**TTL**: 7 days (604,800 seconds)

## Business Logic

### Adding Items to Cart

1. Validate product ID
2. Fetch product details from Product Service
3. Check if product is active
4. Verify stock availability
5. Add/update item in cart
6. Save to Redis with 7-day expiry

### Stock Validation

Before adding or updating items, the service checks stock availability with the Product Service to ensure:
- Product exists
- Product is active
- Sufficient stock is available

### Cart Expiry

- Carts automatically expire after 7 days of inactivity
- Each cart operation resets the expiry timer
- Expired carts are automatically removed by Redis

## Integration with Other Services

### Product Service
- Fetches product details (name, price, image)
- Validates product existence and status
- Checks stock availability

**Endpoints Used**:
- `GET /api/v1/products/:id` - Get product details
- `GET /api/v1/products/:id/stock/check?quantity=N` - Check stock

## Error Handling

The service returns appropriate HTTP status codes:

- `200 OK` - Successful requests
- `201 Created` - Item added to cart
- `400 Bad Request` - Invalid input or insufficient stock
- `401 Unauthorized` - Authentication required or failed
- `404 Not Found` - Cart empty or item not found
- `500 Internal Server Error` - Server errors

Error responses:
```json
{
  "error": "Error message here"
}
```

## Testing

### Manual Testing with cURL

**Get JWT token first** (from User Service):
```bash
TOKEN=$(curl -X POST http://localhost:8002/api/v1/users/login \
  -H "Content-Type: application/json" \
  -d '{"email":"john.doe@example.com","password":"Password123!"}' \
  | jq -r '.token')
```

**Add item to cart:**
```bash
curl -X POST http://localhost:8003/api/v1/cart/items \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "productId": 1,
    "quantity": 2
  }'
```

**Get cart:**
```bash
curl http://localhost:8003/api/v1/cart \
  -H "Authorization: Bearer $TOKEN"
```

**Update item quantity:**
```bash
curl -X PUT http://localhost:8003/api/v1/cart/items/1 \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"quantity": 5}'
```

**Remove item:**
```bash
curl -X DELETE http://localhost:8003/api/v1/cart/items/1 \
  -H "Authorization: Bearer $TOKEN"
```

**Clear cart:**
```bash
curl -X DELETE http://localhost:8003/api/v1/cart \
  -H "Authorization: Bearer $TOKEN"
```

## Redis Commands

### View cart data in Redis

```bash
# Connect to Redis CLI
redis-cli

# Get all cart keys
KEYS cart:*

# View specific cart
GET cart:{userId}

# Check TTL
TTL cart:{userId}

# Delete cart (for testing)
DEL cart:{userId}
```

## Logging

The service uses Winston for structured JSON logging:

```json
{
  "level": "info",
  "message": "Item added to cart",
  "timestamp": "2024-01-15 10:30:00",
  "userId": "uuid",
  "productId": 1,
  "quantity": 2,
  "service": "cart-service"
}
```

## Security Features

1. **JWT Authentication**: All endpoints require valid JWT token
2. **Product Validation**: Validates products exist and are active
3. **Stock Checking**: Prevents adding out-of-stock items
4. **User Isolation**: Users can only access their own cart

## Performance Considerations

1. **Redis Storage**: Fast in-memory data storage
2. **Connection Pooling**: Efficient Redis connection management
3. **Auto Expiry**: Automatic cleanup of old carts
4. **Minimal Database Calls**: Product details cached in cart

## Production Considerations

1. **Redis Persistence**: Configure Redis persistence (RDB/AOF)
2. **Redis Clustering**: Use Redis Cluster for high availability
3. **Connection Retry**: Automatic reconnection to Redis
4. **Error Handling**: Graceful degradation on service failures
5. **Monitoring**: Monitor Redis memory usage and eviction
6. **Rate Limiting**: Implement rate limiting to prevent abuse

## Future Enhancements

- [ ] Guest cart support (session-based)
- [ ] Cart merge on login
- [ ] Save for later functionality
- [ ] Cart sharing via link
- [ ] Product recommendations in cart
- [ ] Discount/coupon code support
- [ ] Cart abandonment tracking
- [ ] Unit and integration tests
- [ ] GraphQL API
- [ ] Real-time cart updates via WebSocket

## Troubleshooting

### Redis Connection Issues

If you see Redis connection errors:
1. Verify Redis is running: `redis-cli ping`
2. Check Redis host and port in `.env`
3. Verify firewall rules
4. Check Redis logs

### Product Service Integration Issues

If product validation fails:
1. Ensure Product Service is running
2. Check PRODUCT_SERVICE_URL in `.env`
3. Verify network connectivity
4. Check Product Service logs

### Authentication Issues

If you get authentication errors:
1. Ensure JWT_SECRET matches User Service
2. Check token hasn't expired
3. Verify token format: `Bearer {token}`
4. Ensure User Service is accessible

## License

MIT
