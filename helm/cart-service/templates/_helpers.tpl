{{- define "app.name" -}}
{{- .Chart.Name }}
{{- end }}

{{- define "app.runtimeEnv" -}}
- name: SERVER_PORT
  value: "8003"
- name: AWS_REGION
  value: {{ .Values.awsRegion | default "us-east-1" | quote }}
- name: REDIS_ENABLED
  value: "true"
- name: REDIS_TLS
  value: "true"
- name: REDIS_HOST
  valueFrom:
    secretKeyRef:
      name: cart-redis
      key: host
- name: REDIS_PORT
  valueFrom:
    secretKeyRef:
      name: cart-redis
      key: port
- name: REDIS_USERNAME
  valueFrom:
    secretKeyRef:
      name: cart-redis
      key: username
- name: REDIS_REPLICATION_GROUP_ID
  valueFrom:
    secretKeyRef:
      name: cart-redis
      key: replication_group_id
{{- end }}
