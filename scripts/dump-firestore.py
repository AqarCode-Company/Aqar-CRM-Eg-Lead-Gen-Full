#!/usr/bin/env python3
"""Dump every document in the CRM's Firestore database to JSON.

Used once, to move the data into PostgreSQL. The output is consumed by
scripts/migrate-firestore.mjs.

Auth: an OAuth access token with the cloud-platform scope, or a refresh token in
GOOGLE_REFRESH_TOKEN plus the CLI's public client id/secret.

    GOOGLE_ACCESS_TOKEN=... python3 scripts/dump-firestore.py out.json
    GOOGLE_REFRESH_TOKEN=... python3 scripts/dump-firestore.py out.json
"""
import json
import os
import sys
import urllib.parse
import urllib.request

PROJECT = os.environ.get('FIREBASE_PROJECT_ID', 'studio-2123897958-2fe94')
DATABASE = os.environ.get('FIREBASE_DATABASE_ID', '(default)')
CLIENT_ID = '563584335869-fgrhgmd47bqnekij5i8b5pr03ho849e6.apps.googleusercontent.com'
CLIENT_SECRET = 'j9iVZfS8kkCEFUPaAeJV0sAi'

BASE = (
    f'https://firestore.googleapis.com/v1/projects/{PROJECT}'
    f'/databases/{urllib.parse.quote(DATABASE)}/documents'
)


def access_token() -> str:
    token = os.environ.get('GOOGLE_ACCESS_TOKEN')
    if token:
        return token
    refresh = os.environ.get('GOOGLE_REFRESH_TOKEN')
    if not refresh:
        sys.exit('Set GOOGLE_ACCESS_TOKEN or GOOGLE_REFRESH_TOKEN')
    body = urllib.parse.urlencode({
        'client_id': CLIENT_ID,
        'client_secret': CLIENT_SECRET,
        'refresh_token': refresh,
        'grant_type': 'refresh_token',
    }).encode()
    with urllib.request.urlopen('https://oauth2.googleapis.com/token', body) as response:
        return json.load(response)['access_token']


TOKEN = access_token()


def call(url, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    request = urllib.request.Request(
        url, data=data, method='POST' if data is not None else 'GET'
    )
    request.add_header('Authorization', f'Bearer {TOKEN}')
    request.add_header('Content-Type', 'application/json')
    with urllib.request.urlopen(request) as response:
        return json.load(response)


def decode(value):
    if 'stringValue' in value:
        return value['stringValue']
    if 'integerValue' in value:
        return int(value['integerValue'])
    if 'doubleValue' in value:
        return value['doubleValue']
    if 'booleanValue' in value:
        return value['booleanValue']
    if 'timestampValue' in value:
        return {'__ts': value['timestampValue']}
    if 'nullValue' in value:
        return None
    if 'mapValue' in value:
        return {k: decode(v) for k, v in value['mapValue'].get('fields', {}).items()}
    if 'arrayValue' in value:
        return [decode(item) for item in value['arrayValue'].get('values', [])]
    if 'referenceValue' in value:
        return {'__ref': value['referenceValue']}
    if 'geoPointValue' in value:
        return value['geoPointValue']
    if 'bytesValue' in value:
        return {'__bytes': value['bytesValue']}
    return value


def subcollections(doc_path):
    found, token = [], None
    while True:
        payload = {'pageSize': 200}
        if token:
            payload['pageToken'] = token
        result = call(f'{BASE}/{doc_path}:listCollectionIds', payload)
        found += result.get('collectionIds', [])
        token = result.get('nextPageToken')
        if not token:
            return found


def documents(collection_path):
    found, token = [], None
    while True:
        query = {'pageSize': 300}
        if token:
            query['pageToken'] = token
        result = call(f'{BASE}/{collection_path}?' + urllib.parse.urlencode(query))
        found += result.get('documents', [])
        token = result.get('nextPageToken')
        if not token:
            return found


def walk(collection_path, label):
    rows = []
    for document in documents(collection_path):
        name = document['name'].split('/documents/')[1]
        row = {
            '__id': name.split('/')[-1],
            '__path': name,
            'fields': {k: decode(v) for k, v in document.get('fields', {}).items()},
            '__createTime': document.get('createTime'),
            '__updateTime': document.get('updateTime'),
        }
        subs = subcollections(name)
        if subs:
            row['__subcollections'] = {
                sub: walk(f'{name}/{sub}', f'{label}/{row["__id"]}/{sub}') for sub in subs
            }
        rows.append(row)
    print(f'{label}: {len(rows)}', file=sys.stderr, flush=True)
    return rows


def main():
    if len(sys.argv) < 2:
        sys.exit('Usage: dump-firestore.py <output.json>')
    result = {name: walk(name, name) for name in subcollections('')}
    with open(sys.argv[1], 'w', encoding='utf-8') as handle:
        json.dump(result, handle, ensure_ascii=False)
    print('written', sys.argv[1], file=sys.stderr)


if __name__ == '__main__':
    main()
