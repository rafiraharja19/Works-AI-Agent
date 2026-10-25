#!/bin/sh
# Reads the key from the environment; nothing is stored in this file.
token="${WEATHER_TOKEN:?set WEATHER_TOKEN first}"
curl -fsS -H "Authorization: Bearer ${token}" "https://api.example.com/forecast?city=$1"
