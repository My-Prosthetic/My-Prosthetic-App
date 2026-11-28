<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use App\Models\User;

class ProsthetistsSeeder extends Seeder
{
    public function run(): void
    {
        $specialists = [
            [
                'name' => 'Jan Kowalski',
                'email' => 'jan.kowalski.prosthetist@example.com',
            ],
            [
                'name' => 'Anna Nowak',
                'email' => 'anna.nowak.prosthetist@example.com',
            ],
            [
                'name' => 'Piotr Wiśniewski',
                'email' => 'piotr.wisniewski.prosthetist@example.com',
            ],
        ];

        foreach ($specialists as $specialist) {
            User::updateOrCreate(
                ['email' => $specialist['email']],
                [
                    'id' => (string) Str::uuid(),
                    'name' => $specialist['name'],
                    'password' => Hash::make(Str::random(32)),
                    'role' => 'prosthetist',
                    'email_verified_at' => now(),
                ]
            );
        }
    }
}
