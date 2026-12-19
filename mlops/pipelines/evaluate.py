"""Evaluasi nlp-service terhadap data uji, dicatat ke MLflow.

TODO: definisikan metrik bersama Fajar (mis. akurasi level HSK, tingkat parse-error JSON /translate, latensi).
Kerangka ini hanya mengukur yang bisa diukur tanpa label: tingkat sukses dan latensi panggilan.
"""
import json, pathlib, time, urllib.request
import mlflow, yaml

P = yaml.safe_load(open('params.yaml', encoding='utf8'))

def post(path, body):
    req = urllib.request.Request(P['eval']['nlp_url'] + path, json.dumps(body).encode(), {'content-type': 'application/json'})
    t = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r), time.perf_counter() - t
    except Exception:
        return None, time.perf_counter() - t

def main():
    lines = [json.loads(l)['line'] for l in open(P['eval']['dataset'], encoding='utf8') if l.strip()]
    ok, lat = 0, []
    for l in lines:
        r, dt = post('/v1/translate', {'lines': [l]})
        lat.append(dt); ok += bool(r and r['translations'][0])
    m = {'translate_success_rate': ok / len(lines), 'translate_latency_mean_s': sum(lat) / len(lat)}
    mlflow.set_tracking_uri(P['mlflow']['tracking_uri']); mlflow.set_experiment(P['mlflow']['experiment'])
    with mlflow.start_run():
        mlflow.log_params({'n_lines': len(lines)}); mlflow.log_metrics(m)
    json.dump(m, open('metrics.json', 'w'), indent=1)
    print(m)

if __name__ == '__main__':
    main()
