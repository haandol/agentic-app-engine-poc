#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:8000}"
JSON_FMT="jq ."

echo "=== Agentic App Engine PoC Demo ==="
echo ""

echo "1. Creating GET /greet endpoint..."
curl -s -X POST "$BASE_URL/admin/generate" \
  -H "Content-Type: application/json" \
  -d '{"spec":"GET /greet?name=X 는 {\"msg\":\"Hello, X\"} 를 반환. name이 없으면 World를 기본값으로 사용"}' | $JSON_FMT
echo ""

echo "2. Calling GET /greet?name=World..."
curl -s "$BASE_URL/api/greet?name=World" | $JSON_FMT
echo ""

echo "3. Checking routes..."
curl -s "$BASE_URL/admin/routes" | $JSON_FMT
echo ""

echo "4. Modifying /greet to respond in Korean..."
curl -s -X POST "$BASE_URL/admin/generate" \
  -H "Content-Type: application/json" \
  -d '{"spec":"/greet 응답을 \"안녕, {name}\" 형식 한글로 바꿔줘"}' | $JSON_FMT
echo ""

echo "5. Calling modified GET /greet?name=World..."
curl -s "$BASE_URL/api/greet?name=World" | $JSON_FMT
echo ""

echo "6. Checking git history..."
curl -s "$BASE_URL/admin/history" | $JSON_FMT
echo ""

echo "7. Rolling back to previous version..."
curl -s -X POST "$BASE_URL/admin/rollback" \
  -H "Content-Type: application/json" \
  -d '{}' | $JSON_FMT
echo ""

echo "8. Calling rolled-back GET /greet?name=World..."
curl -s "$BASE_URL/api/greet?name=World" | $JSON_FMT
echo ""

echo "=== Demo Complete ==="
