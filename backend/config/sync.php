<?php

return [

    'rate_limit' => (int) env('SYNC_RATE_LIMIT', 30),

    'max_records' => (int) env('SYNC_MAX_RECORDS', 1000),

];
