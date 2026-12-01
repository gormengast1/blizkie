# Аудит дизайна: bash tools/run.sh <метка> . <порт>  (нужны python3 + playwright + chrome)
# run.sh <label> <repo dir> <port>
set -e
rm -rf /tmp/au_$1 && mkdir /tmp/au_$1
cd $2 && DB_PATH=/tmp/au_$1/t.db node --disable-warning=ExperimentalWarning src/seed.js 1 >/dev/null
# анкета Нигоры: черновики для задачи T4
node --disable-warning=ExperimentalWarning --input-type=module -e "
import { openDb } from './src/db.js'; import * as S from './src/store.js';
const db = openDb('/tmp/au_$1/t.db'); const n = S.listPeople(db, 1).find(p => p.name === 'Нигора');
S.addFact(db, 1, n.id, { category: 'never', value: 'Цитрусы', source: 'form', status: 'draft' });"
(DB_PATH=/tmp/au_$1/t.db DEV_USER_ID=1 PORT=$3 node --disable-warning=ExperimentalWarning src/server.js > /tmp/au_$1/log 2>&1 &)
sleep 1.5
python3 "$(dirname "$0")/audit.py" $1 $3 "$4"
pkill -f "PORT=$3" || true
