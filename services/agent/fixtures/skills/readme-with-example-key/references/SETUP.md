# Setup

Create a free key on the provider's website, then put it in your environment. Never paste it into this file.

```yaml
api_key: "your-api-key-here"
password: <your-password>
token: ${WEATHER_TOKEN}
```

```bash
export WEATHER_TOKEN="xxxxxxxxxxxxxxxxxxxx"
curl -H "Authorization: Bearer $WEATHER_TOKEN" "https://api.example.com/forecast?city=$1"
```
