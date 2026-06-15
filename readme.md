# Reproduction: aws-sdk-js-v3 issue #8101

Reported that container credential refresh failed.
https://github.com/aws/aws-sdk-js-v3/issues/8101

This repository is an attempted reproduction of the issue.

## How to run

You need to have AWS credentials available in the test machine. It
does not need to be deployed anywhere, as your personal credentials can be used.
The only request is S3 ListBuckets (limit=1).

```bash
npm install
npm test
```

This starts a mock container credentials endpoint that returns real AWS credentials
(from your local credential chain) with a short 5m10s to expiration.

The app polls S3 every 5s and logs credential state, showing the refresh behavior.

## Explanation of output

Because of the 5m10s expiration, every 10s this falls below the 5-minute AWS SDK
soft refresh window, so you'll see another request made to the mock endpoint.

The mock server also rotates the token file every 8s with a timestamp value.

The current output shows that the SDK is functioning as intended. The lines
containing:

```sh
Server: credential request received authorization = ... 
```

indicate that the SDK picks up the new token whenever it enters the refresh window,
and sends it to the server when requesting new credentials.


```sh
npm test

> test
> node 8101-app.mjs

External (server): rotated token file to ->  abcd_2026_06_15_13_48_14
Server: credential request received authorization = abcd_2026_06_15_13_48_14
2026-06-15T17:48:15.144Z S3 Response Status 200 credential TTL 9.77s
2026-06-15T17:48:17.984Z S3 Response Status 200 credential TTL 6.93s
2026-06-15T17:48:20.981Z S3 Response Status 200 credential TTL 3.94s
External (server): rotated token file to ->  abcd_2026_06_15_13_48_22
2026-06-15T17:48:23.981Z S3 Response Status 200 credential TTL 0.94s
Server: credential request received authorization = abcd_2026_06_15_13_48_22
2026-06-15T17:48:26.985Z S3 Response Status 200 credential TTL 9.93s
2026-06-15T17:48:29.987Z S3 Response Status 200 credential TTL 6.93s
External (server): rotated token file to ->  abcd_2026_06_15_13_48_30
2026-06-15T17:48:32.986Z S3 Response Status 200 credential TTL 3.93s
2026-06-15T17:48:35.984Z S3 Response Status 200 credential TTL 0.93s
External (server): rotated token file to ->  abcd_2026_06_15_13_48_38
Server: credential request received authorization = abcd_2026_06_15_13_48_38
2026-06-15T17:48:38.988Z S3 Response Status 200 credential TTL 9.93s
2026-06-15T17:48:41.992Z S3 Response Status 200 credential TTL 6.93s
2026-06-15T17:48:44.988Z S3 Response Status 200 credential TTL 3.93s
External (server): rotated token file to ->  abcd_2026_06_15_13_48_46
2026-06-15T17:48:47.989Z S3 Response Status 200 credential TTL 0.93s
```