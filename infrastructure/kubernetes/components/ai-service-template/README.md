# AI service template

Prompt processor, agent runtime and memory service do not exist as separate services yet; the agent runtime is part of the API today. This template is the slot for them, and for any other AI microservice, once one is built. It gives a hardened Deployment, Service, ServiceAccount, HPA, PDB and NetworkPolicy that already fit the platform's isolation rules.

## Instantiate (example: `prompt-processor`)

Create `infrastructure/kubernetes/base/ai/prompt-processor/kustomization.yaml`:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../../../components/ai-service-template
labels:
  - pairs:
      app.kubernetes.io/name: prompt-processor
    includeSelectors: true
    includeTemplates: true
patches:
  - target:
      name: ai-service
    patch: |-
      - op: replace
        path: /metadata/name
        value: prompt-processor
  - target:
      kind: Deployment
    patch: |-
      - op: replace
        path: /spec/template/spec/serviceAccountName
        value: prompt-processor
      - op: replace
        path: /spec/template/spec/containers/0/env/1/value
        value: prompt-processor
      - op: replace
        path: /spec/template/spec/containers/0/image
        value: wavenexa/prompt-processor
  # The NetworkPolicy selects its own pods.
  - target:
      kind: NetworkPolicy
    patch: |-
      - op: replace
        path: /spec/podSelector/matchLabels
        value: {app.kubernetes.io/name: prompt-processor}
  - target:
      kind: PodDisruptionBudget
    patch: |-
      - op: replace
        path: /spec/selector/matchLabels
        value: {app.kubernetes.io/name: prompt-processor}
```

Then:

1. Add `- prompt-processor` to `base/ai/kustomization.yaml`.
2. Add the image `wavenexa/prompt-processor` to `images:` in `base/kustomization.yaml`, and to the CI image list.
3. If clients other than `wavenexa.ai/ai-client` pods call it, extend its NetworkPolicy.
4. For queue- or request-based scaling, add a ScaledObject to `components/keda`.

Suggested names: `prompt-processor`, `agent-runtime`, `memory-service`.
