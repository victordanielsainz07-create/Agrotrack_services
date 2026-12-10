#!/bin/bash
# AgroTrack - despliegue en AWS con AWS CLI (ejecutar en AWS CloudShell, us-east-1)
#   source backend/infra/deploy.sh
#   export AWS_PAGER=""
#   tokens && tablas && roles && lambdas && api && web && semilla && pruebas && info
#   (no usar "| tail" tras una función: correría en subshell y perdería las variables)
#   limpiar      <- elimina TODO (usar después de la revisión del docente)
# Requiere en backend/infra/: devices.json (dispositivos con token_sha256; el token en claro NO se guarda aquí)
export AWS_DEFAULT_REGION=us-east-1 AWS_PAGER=""
P=agrotrack
D=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)   # raíz del repositorio
# Lambda -> carpeta del código: ingest=ingest_telemetry, api=get_shipments, telemetry=get_telemetry
declare -A SRC=([ingest]=ingest_telemetry [api]=get_shipments [telemetry]=get_telemetry)
FUNCS="ingest api telemetry"
ST=~/.agrotrack.env; touch $ST; source $ST
ACC=$(aws sts get-caller-identity --query Account --output text)
T_DEV=AgroTrack-Devices; T_SHP=AgroTrack-Shipments; T_TEL=AgroTrack-Telemetry; T_ALR=AgroTrack-Alerts
t(){ echo; echo "===== $* ====="; }
s(){ sed -i "/^$1=/d" $ST; echo "$1=$2" >> $ST; export $1="$2"; }
arn(){ echo "arn:aws:dynamodb:$AWS_DEFAULT_REGION:$ACC:table/$1"; }

tokens(){
  t "0) Tokens de los nodos (se generan aquí; solo su hash SHA-256 va a DynamoDB)"
  for n in 001 002; do
    f=~/.agrotrack_tok_$n
    [ -s $f ] || { python3 -c "import secrets,sys;print('agt'+sys.argv[1]+'_'+secrets.token_hex(16))" $n > $f; chmod 600 $f; echo "Token nuevo para AGT-ESP32-$n en $f"; }
  done
  python3 - "$D/backend/infra/devices.json" <<'PY'
import hashlib, json, os, sys
p = sys.argv[1]; d = json.load(open(p))
for req in d["AgroTrack-Devices"]:
    item = req["PutRequest"]["Item"]; n = item["device_id"]["S"][-3:]
    tok = open(os.path.expanduser(f"~/.agrotrack_tok_{n}")).read().strip()
    item["token_sha256"]["S"] = hashlib.sha256(tok.encode()).hexdigest()
json.dump(d, open(p, "w"), ensure_ascii=False, indent=1)
print("devices.json actualizado con el hash de cada token")
PY
}

tablas(){
  t "1) Tablas DynamoDB (capacidad aprovisionada dentro de la capa gratuita: 25 RCU/WCU)"
  aws dynamodb create-table --table-name $T_DEV --attribute-definitions AttributeName=device_id,AttributeType=S \
    --key-schema AttributeName=device_id,KeyType=HASH --provisioned-throughput ReadCapacityUnits=2,WriteCapacityUnits=2 \
    --tags Key=Proyecto,Value=AgroTrack --query TableDescription.TableName --output text
  aws dynamodb create-table --table-name $T_SHP --attribute-definitions AttributeName=shipment_id,AttributeType=S \
    --key-schema AttributeName=shipment_id,KeyType=HASH --provisioned-throughput ReadCapacityUnits=2,WriteCapacityUnits=2 \
    --tags Key=Proyecto,Value=AgroTrack --query TableDescription.TableName --output text
  aws dynamodb create-table --table-name $T_TEL \
    --attribute-definitions AttributeName=shipment_id,AttributeType=S AttributeName=timestamp,AttributeType=S \
    --key-schema AttributeName=shipment_id,KeyType=HASH AttributeName=timestamp,KeyType=RANGE \
    --provisioned-throughput ReadCapacityUnits=5,WriteCapacityUnits=5 \
    --tags Key=Proyecto,Value=AgroTrack --query TableDescription.TableName --output text
  aws dynamodb create-table --table-name $T_ALR \
    --attribute-definitions AttributeName=shipment_id,AttributeType=S AttributeName=alert_ts,AttributeType=S \
    --key-schema AttributeName=shipment_id,KeyType=HASH AttributeName=alert_ts,KeyType=RANGE \
    --provisioned-throughput ReadCapacityUnits=2,WriteCapacityUnits=2 \
    --tags Key=Proyecto,Value=AgroTrack --query TableDescription.TableName --output text
  for x in $T_DEV $T_SHP $T_TEL $T_ALR; do aws dynamodb wait table-exists --table-name $x; done
  aws dynamodb describe-table --table-name $T_TEL --query 'Table.{Tabla:TableName,Estado:TableStatus,Claves:KeySchema}' --output json
  echo "Tablas activas: $T_DEV $T_SHP $T_TEL $T_ALR"
}

roles(){
  t "2) Roles IAM de las Lambdas (mínimo privilegio, separados para escritura y consulta)"
  cat > /tmp/trust.json <<EOF
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}
EOF
  cat > /tmp/ingest.json <<EOF
{"Version":"2012-10-17","Statement":[
 {"Sid":"EscribirTelemetria","Effect":"Allow","Action":["dynamodb:PutItem","dynamodb:GetItem","dynamodb:Query"],"Resource":"$(arn $T_TEL)"},
 {"Sid":"ValidarDispositivo","Effect":"Allow","Action":["dynamodb:GetItem","dynamodb:UpdateItem"],"Resource":"$(arn $T_DEV)"},
 {"Sid":"ValidarEnvio","Effect":"Allow","Action":["dynamodb:GetItem"],"Resource":"$(arn $T_SHP)"},
 {"Sid":"RegistrarAlertas","Effect":"Allow","Action":["dynamodb:PutItem","dynamodb:Query"],"Resource":"$(arn $T_ALR)"}]}
EOF
  cat > /tmp/api.json <<EOF
{"Version":"2012-10-17","Statement":[
 {"Sid":"GestionEnvios","Effect":"Allow","Action":["dynamodb:PutItem","dynamodb:GetItem","dynamodb:UpdateItem","dynamodb:Scan"],"Resource":"$(arn $T_SHP)"},
 {"Sid":"LeerDispositivos","Effect":"Allow","Action":["dynamodb:Scan"],"Resource":"$(arn $T_DEV)"},
 {"Sid":"LeerAlertas","Effect":"Allow","Action":["dynamodb:Scan","dynamodb:Query"],"Resource":"$(arn $T_ALR)"}]}
EOF
  cat > /tmp/telemetry.json <<EOF
{"Version":"2012-10-17","Statement":[
 {"Sid":"LeerTelemetria","Effect":"Allow","Action":["dynamodb:Query"],"Resource":"$(arn $T_TEL)"}]}
EOF
  for r in $FUNCS; do
    aws iam create-role --role-name $P-$r-role --assume-role-policy-document file:///tmp/trust.json \
      --tags Key=Proyecto,Value=AgroTrack --query Role.Arn --output text
    aws iam attach-role-policy --role-name $P-$r-role --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
    aws iam put-role-policy --role-name $P-$r-role --policy-name $P-$r-dynamodb --policy-document file:///tmp/$r.json
  done
  aws iam get-role-policy --role-name $P-ingest-role --policy-name $P-ingest-dynamodb --query PolicyDocument --output json
  echo "Esperando propagación de IAM..."; sleep 12
}

lambdas(){
  t "3) Funciones Lambda (Python 3.12)"
  # Cada Lambda recibe solo las tablas que usa (variables de entorno, sin nombres fijos en el código)
  declare -A ENVS=(
    [ingest]="Variables={DEVICES_TABLE=$T_DEV,SHIPMENTS_TABLE=$T_SHP,TELEMETRY_TABLE=$T_TEL,ALERTS_TABLE=$T_ALR,ALERT_PERSISTENCE=3}"
    [api]="Variables={SHIPMENTS_TABLE=$T_SHP,DEVICES_TABLE=$T_DEV,ALERTS_TABLE=$T_ALR}"
    [telemetry]="Variables={TELEMETRY_TABLE=$T_TEL}")
  for f in $FUNCS; do
    ENV="${ENVS[$f]}"
    (cd $D/backend/lambdas/${SRC[$f]} && rm -f /tmp/$f.zip && zip -q /tmp/$f.zip lambda_function.py)
    aws lambda create-function --function-name $P-$f --runtime python3.12 --handler lambda_function.lambda_handler \
      --role arn:aws:iam::$ACC:role/$P-$f-role --zip-file fileb:///tmp/$f.zip --timeout 10 --memory-size 128 \
      --environment "$ENV" --tags Proyecto=AgroTrack \
      --query '{Funcion:FunctionName,Runtime:Runtime,Memoria:MemorySize,Rol:Role}' --output table
  done
  for f in $FUNCS; do aws lambda wait function-active-v2 --function-name $P-$f; done
}

api(){
  t "4) API Gateway HTTP API + rutas + stage prod"
  s API_ID $(aws apigatewayv2 create-api --name $P-http-api --protocol-type HTTP --tags Proyecto=AgroTrack --query ApiId --output text)
  for f in $FUNCS; do
    s INT_$f $(aws apigatewayv2 create-integration --api-id $API_ID --integration-type AWS_PROXY \
      --integration-uri arn:aws:lambda:$AWS_DEFAULT_REGION:$ACC:function:$P-$f --payload-format-version 2.0 \
      --query IntegrationId --output text)
    aws lambda add-permission --function-name $P-$f --statement-id apigw-invoke --action lambda:InvokeFunction \
      --principal apigateway.amazonaws.com --source-arn "arn:aws:execute-api:$AWS_DEFAULT_REGION:$ACC:$API_ID/*/*" --output text >/dev/null
  done
  aws apigatewayv2 create-route --api-id $API_ID --route-key "POST /telemetry" --target integrations/$INT_ingest --query RouteKey --output text
  for r in "POST /shipments" "GET /shipments" "GET /shipments/{id}" "PUT /shipments/{id}" "PATCH /shipments/{id}/status" \
           "GET /devices" "GET /alerts"; do
    aws apigatewayv2 create-route --api-id $API_ID --route-key "$r" --target integrations/$INT_api --query RouteKey --output text
  done
  for r in "GET /shipments/{id}/telemetry" "GET /shipments/{id}/latest"; do
    aws apigatewayv2 create-route --api-id $API_ID --route-key "$r" --target integrations/$INT_telemetry --query RouteKey --output text
  done
  aws apigatewayv2 create-stage --api-id $API_ID --stage-name prod --auto-deploy \
    --default-route-settings ThrottlingBurstLimit=20,ThrottlingRateLimit=10 --query '{Stage:StageName,AutoDeploy:AutoDeploy}' --output table
  s API_URL "https://$API_ID.execute-api.$AWS_DEFAULT_REGION.amazonaws.com/prod"
  echo "API: $API_URL"
}

web(){
  t "5) Frontend: bucket S3 privado + CloudFront con Origin Access Control"
  s BUCKET $P-web-$ACC
  aws s3api create-bucket --bucket $BUCKET --query Location --output text
  aws s3api put-public-access-block --bucket $BUCKET --public-access-block-configuration \
    BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
  aws s3api put-bucket-tagging --bucket $BUCKET --tagging 'TagSet=[{Key=Proyecto,Value=AgroTrack}]'
  s OAC $(aws cloudfront create-origin-access-control --origin-access-control-config \
    Name=$P-oac,SigningProtocol=sigv4,SigningBehavior=always,OriginAccessControlOriginType=s3 --query OriginAccessControl.Id --output text)
  cat > /tmp/cf.json <<EOF
{"CallerReference":"$P-$(date +%s)","Comment":"AgroTrack frontend","Enabled":true,"DefaultRootObject":"index.html","PriceClass":"PriceClass_100",
 "Origins":{"Quantity":1,"Items":[{"Id":"s3-web","DomainName":"$BUCKET.s3.$AWS_DEFAULT_REGION.amazonaws.com","OriginAccessControlId":"$OAC","S3OriginConfig":{"OriginAccessIdentity":""}}]},
 "DefaultCacheBehavior":{"TargetOriginId":"s3-web","ViewerProtocolPolicy":"redirect-to-https","CachePolicyId":"658327ea-f89d-4fab-a63d-7e88639e58f6","Compress":true,
   "AllowedMethods":{"Quantity":2,"Items":["GET","HEAD"],"CachedMethods":{"Quantity":2,"Items":["GET","HEAD"]}}},
 "CustomErrorResponses":{"Quantity":2,"Items":[
   {"ErrorCode":403,"ResponsePagePath":"/index.html","ResponseCode":"200","ErrorCachingMinTTL":10},
   {"ErrorCode":404,"ResponsePagePath":"/index.html","ResponseCode":"200","ErrorCachingMinTTL":10}]}}
EOF
  aws cloudfront create-distribution --distribution-config file:///tmp/cf.json --query 'Distribution.[Id,DomainName]' --output text > /tmp/cfout
  s CF_ID $(cut -f1 /tmp/cfout); s CF_DOMAIN $(cut -f2 /tmp/cfout)
  cat > /tmp/bp.json <<EOF
{"Version":"2012-10-17","Statement":[{"Sid":"SoloCloudFront","Effect":"Allow","Principal":{"Service":"cloudfront.amazonaws.com"},
 "Action":"s3:GetObject","Resource":"arn:aws:s3:::$BUCKET/*","Condition":{"StringEquals":{"AWS:SourceArn":"arn:aws:cloudfront::$ACC:distribution/$CF_ID"}}}]}
EOF
  aws s3api put-bucket-policy --bucket $BUCKET --policy file:///tmp/bp.json
  [ -z "$API_ID" ] && { echo "Falta API_ID: ejecuta api primero (sin tuberías)"; return 1; }
  # La URL de la API se inyecta en tiempo de compilación con VITE_API_GATEWAY_URL (archivo .env.production)
  echo "VITE_API_GATEWAY_URL=$API_URL" > $D/frontend/.env.production
  (cd $D/frontend && npm install --no-audit --no-fund --loglevel=error && npm run build) || return 1
  aws s3 sync $D/frontend/dist s3://$BUCKET --delete --exclude index.html --cache-control "public,max-age=31536000,immutable" --only-show-errors
  aws s3 cp $D/frontend/dist/index.html s3://$BUCKET/index.html --cache-control "no-cache" --only-show-errors
  aws s3 ls s3://$BUCKET --recursive --human-readable
  t "6) CORS de la API solo para el dominio del frontend"
  aws apigatewayv2 update-api --api-id $API_ID --cors-configuration \
    '{"AllowOrigins":["https://'$CF_DOMAIN'","http://localhost:5173"],"AllowMethods":["GET","POST","PUT","PATCH","OPTIONS"],"AllowHeaders":["content-type","x-device-token"],"MaxAge":3600}' \
    --query CorsConfiguration --output json
  echo "Frontend: https://$CF_DOMAIN  (CloudFront tarda unos minutos en quedar Deployed)"
}

publicar(){
  t "Recompilar y publicar solo el frontend"
  echo "VITE_API_GATEWAY_URL=$API_URL" > $D/frontend/.env.production
  (cd $D/frontend && npm run build) || return 1
  aws s3 sync $D/frontend/dist s3://$BUCKET --delete --exclude index.html --cache-control "public,max-age=31536000,immutable" --only-show-errors
  aws s3 cp $D/frontend/dist/index.html s3://$BUCKET/index.html --cache-control "no-cache" --only-show-errors
  aws cloudfront create-invalidation --distribution-id $CF_ID --paths "/*" --query Invalidation.Status --output text
}

semilla(){
  t "7) Registrar dispositivos (hash del token) y envíos"
  aws dynamodb batch-write-item --request-items file://$D/backend/infra/devices.json --query 'length(UnprocessedItems)' --output text
  for f in $D/backend/infra/shipment_*.json; do
    curl -s -X POST "$API_URL/shipments" -H "Content-Type: application/json" -d @$f -w "  -> HTTP %{http_code}\n" | cut -c1-150
  done
}

pruebas(){
  t "8) Pruebas de la API (T04 ingesta, T05 persistencia, T06 validación)"
  TOK=$(cat ~/.agrotrack_tok_001 2>/dev/null)
  TS=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  MSG='{"device_id":"AGT-ESP32-001","shipment_id":"ENV-2026-001","message_id":"curl-'$TS'","timestamp":"'$TS'","temperature_c":24.6,"humidity_pct":66.2,"gps_valid":true,"latitude":19.2365,"longitude":-104.566,"speed_kmh":0}'
  echo "-- Mensaje válido con token correcto"
  curl -s -X POST "$API_URL/telemetry" -H "Content-Type: application/json" -H "X-Device-Token: $TOK" -d "$MSG" -w "  -> HTTP %{http_code}\n"
  echo "-- Mismo mensaje otra vez (reintento: no se duplica)"
  curl -s -X POST "$API_URL/telemetry" -H "Content-Type: application/json" -H "X-Device-Token: $TOK" -d "$MSG" -w "  -> HTTP %{http_code}\n"
  echo "-- Sin token"
  curl -s -X POST "$API_URL/telemetry" -H "Content-Type: application/json" -d "$MSG" -w "  -> HTTP %{http_code}\n"
  echo "-- Token incorrecto"
  curl -s -X POST "$API_URL/telemetry" -H "Content-Type: application/json" -H "X-Device-Token: token-falso" -d "$MSG" -w "  -> HTTP %{http_code}\n"
  echo "-- JSON mal formado"
  curl -s -X POST "$API_URL/telemetry" -H "Content-Type: application/json" -H "X-Device-Token: $TOK" -d '{"device_id":"AGT-ESP32-001","temperature_c":"alta"' -w "  -> HTTP %{http_code}\n"
  echo "-- Valores fuera de rango"
  curl -s -X POST "$API_URL/telemetry" -H "Content-Type: application/json" -H "X-Device-Token: $TOK" \
    -d '{"device_id":"AGT-ESP32-001","shipment_id":"ENV-2026-001","message_id":"x","timestamp":"'$TS'","temperature_c":900,"humidity_pct":140}' -w "  -> HTTP %{http_code}\n"
  echo "-- Consulta GET /shipments/ENV-2026-001/latest"
  curl -s "$API_URL/shipments/ENV-2026-001/latest" -w "  -> HTTP %{http_code}\n"
}

info(){
  t "AgroTrack desplegado"
  echo "Frontend (CloudFront): https://$CF_DOMAIN"
  echo "API (prod):            $API_URL"
  echo "Estado CloudFront:     $(aws cloudfront get-distribution --id $CF_ID --query Distribution.Status --output text)"
  for x in $T_DEV $T_SHP $T_TEL $T_ALR; do
    echo "$x: $(aws dynamodb scan --table-name $x --select COUNT --query Count --output text) elementos"
  done
}

limpiar(){
  t "Eliminar AgroTrack"
  aws cloudfront get-distribution-config --id $CF_ID --query DistributionConfig --output json > /tmp/cfcfg.json
  ETAG=$(aws cloudfront get-distribution-config --id $CF_ID --query ETag --output text)
  python3 -c "import json;c=json.load(open('/tmp/cfcfg.json'));c['Enabled']=False;json.dump(c,open('/tmp/cfcfg.json','w'))"
  aws cloudfront update-distribution --id $CF_ID --if-match $ETAG --distribution-config file:///tmp/cfcfg.json --query Distribution.Status --output text
  echo "Esperando a que CloudFront se deshabilite (puede tardar varios minutos)..."
  aws cloudfront wait distribution-deployed --id $CF_ID
  aws cloudfront delete-distribution --id $CF_ID --if-match $(aws cloudfront get-distribution --id $CF_ID --query ETag --output text) && echo "CloudFront eliminado"
  aws cloudfront delete-origin-access-control --id $OAC --if-match $(aws cloudfront get-origin-access-control --id $OAC --query ETag --output text) && echo "OAC eliminado"
  aws s3 rb s3://$BUCKET --force
  aws apigatewayv2 delete-api --api-id $API_ID && echo "API eliminada"
  for f in $FUNCS; do
    aws lambda delete-function --function-name $P-$f && echo "Lambda $P-$f eliminada"
    aws logs delete-log-group --log-group-name /aws/lambda/$P-$f 2>/dev/null
    aws iam delete-role-policy --role-name $P-$f-role --policy-name $P-$f-dynamodb
    aws iam detach-role-policy --role-name $P-$f-role --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
    aws iam delete-role --role-name $P-$f-role && echo "Rol $P-$f-role eliminado"
  done
  for x in $T_DEV $T_SHP $T_TEL $T_ALR; do aws dynamodb delete-table --table-name $x --query TableDescription.TableName --output text; done
  rm -f $ST ~/.agrotrack_tok_*
  t "Verificación"
  echo "Tablas AgroTrack: $(aws dynamodb list-tables --query 'length(TableNames[?starts_with(@, `AgroTrack`)])')"
  echo "Lambdas agrotrack: $(aws lambda list-functions --query 'length(Functions[?starts_with(FunctionName, `agrotrack`)])')"
  echo "APIs agrotrack: $(aws apigatewayv2 get-apis --query 'length(Items[?Name==`agrotrack-http-api`])')"
  echo "Distribuciones CloudFront: $(aws cloudfront list-distributions --query 'length(DistributionList.Items || `[]`)')"
}
