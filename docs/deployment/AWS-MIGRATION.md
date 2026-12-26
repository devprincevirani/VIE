# Hosting on AWS

AWS is one option for M7. The owner chooses a host after comparing cost and effort. Nothing is created before that, and local development never needs AWS.

## What would run where

| VIE | AWS |
|---|---|
| Web app and Core | ECS Fargate behind a load balancer |
| Image and AI | ECS Fargate on a private network |
| Vision | ECS on GPU servers, because Fargate has no GPUs |
| PostgreSQL | One RDS server with three databases |
| Redis | ElastiCache with standard nodes |
| Files | S3 |
| Secrets | Secrets Manager |
| Logs and alerts | CloudWatch |
| Docker images | ECR |

## What changes in the code

Only adapters and settings: file storage, secrets and email. If a business rule has to change, fix the interface first.

BullMQ works on ElastiCache, so the message system stays the same. It needs:

- Standard nodes, because the serverless version uses a memory setting that does not suit BullMQ.
- `maxmemory-policy` set to `noeviction`, so Redis never drops waiting work.
- A plan for losing a Redis node. The outbox can send recent messages again, and Core's regular check finds steps that are late.

## Things to test

| Area | Check |
|---|---|
| Uploads | S3 accepts uploads from the web app, and enforces the size limit |
| Connections | All services together stay below the database's connection limit. Each service's pool size is a setting. |
| Shutdown | A service finishes or hands back its work before AWS stops it |
| Network | Image, AI and Vision cannot be reached from the internet |
| Backups | A restore works, and its time is known |

## Order

1. Compare AWS with a simpler host, including monthly cost, and get approval.
2. Build and test the S3, secret and email adapters.
3. Give each service its own key pair for internal tokens.
4. Describe the infrastructure as code, so it can be recreated.
5. Set up a test environment, and use only test photos there.
6. Run end-to-end, load, security and restore tests.
7. Set up the live environment and invite the first company.

## Cost

The load balancer, database, Redis and running services cost money even with no customers. A GPU server costs much more, so add one only if M8 needs it. Use the AWS calculator for real figures before deciding.
