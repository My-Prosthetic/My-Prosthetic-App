<?php

use App\Http\Controllers\AccountSettingsController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\HealthController;
use App\Http\Controllers\OAuthController;
use App\Http\Controllers\OfflinePatientController;
use App\Http\Controllers\PasswordResetOtpController;
use App\Http\Controllers\PatientCardController;
use App\Http\Controllers\PatientProsthesisController;
use App\Http\Controllers\ShareController;
use App\Http\Controllers\SharedPatientController;
use App\Http\Controllers\SpecialistNoteController;
use App\Http\Controllers\SpecialistSearchController;
use App\Http\Controllers\SyncController;
use App\Http\Controllers\WalletEntryController;
use App\Models\OfflinePatient;
use App\Models\SpecialistNote;
use App\Models\WalletEntry;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\Route;

Route::get('/health', HealthController::class);

Route::post('/register', [AuthController::class, 'register'])
    ->middleware('throttle:auth')
    ->name('auth.register');

Route::post('/login', [AuthController::class, 'mobileLogin'])
    ->middleware('throttle:auth')
    ->name('auth.mobile-login');

Route::post('/oauth/login', [OAuthController::class, 'login'])
    ->middleware('throttle:auth')
    ->name('auth.oauth-login');

Route::post('/password-reset/request', [PasswordResetOtpController::class, 'requestCode'])
    ->middleware('throttle:password-reset-request')
    ->name('password-reset.request');
Route::post('/password-reset/verify', [PasswordResetOtpController::class, 'verifyCode'])
    ->middleware('throttle:password-reset-verify')
    ->name('password-reset.verify');
Route::post('/password-reset/confirm', [PasswordResetOtpController::class, 'resetPassword'])
    ->middleware('throttle:password-reset-verify')
    ->name('password-reset.confirm');

Route::middleware('auth:sanctum')->group(function (): void {
    Route::get('/profile', [AuthController::class, 'profile'])->name('auth.profile');
    Route::put('/account/password', [AccountSettingsController::class, 'changePassword'])
        ->middleware('throttle:auth')
        ->name('account.password');
    Route::delete('/account', [AccountSettingsController::class, 'destroy'])
        ->middleware('throttle:auth')
        ->name('account.destroy');
    Route::post('/logout', [AuthController::class, 'mobileLogout'])->name('auth.mobile-logout');
    Route::get('/wallet-entries', [WalletEntryController::class, 'index'])
        ->can('viewAny', WalletEntry::class)
        ->name('wallet-entries.index');
    Route::post('/wallet-entries', [WalletEntryController::class, 'store'])
        ->can('create', WalletEntry::class)
        ->name('wallet-entries.store');
    Route::get('/specialists/search', SpecialistSearchController::class)
        ->middleware('throttle:specialist-search')
        ->name('specialists.search');
    Route::post('/sync', SyncController::class)
        ->middleware('throttle:sync')
        ->name('sync');
    Route::get('/shares', [ShareController::class, 'index'])->name('shares.index');
    Route::get('/shared-patients', [SharedPatientController::class, 'index'])->name('shared-patients.index');
    Route::post('/shared-patients/{patient}/incidents/read', [SharedPatientController::class, 'readIncidents'])
        ->whereUuid('patient')
        ->name('shared-patients.incidents.read');
    Route::delete('/shared-patients/{patient}', [SharedPatientController::class, 'destroy'])
        ->whereUuid('patient')
        ->name('shared-patients.destroy');
    Route::prefix('/offline-patients')->can('manage', OfflinePatient::class)->name('offline-patients.')->group(function (): void {
        Route::post('/import', [OfflinePatientController::class, 'store'])->name('store');
        Route::prefix('/{patient}')->whereUuid('patient')->group(function (): void {
            Route::get('/card', [OfflinePatientController::class, 'show'])->name('card');
            Route::get('/private-note', [OfflinePatientController::class, 'privateNote'])->name('private-note.show');
            Route::post('/private-note', [OfflinePatientController::class, 'savePrivateNote'])->name('private-note.save');
            Route::get('/notes', [OfflinePatientController::class, 'recommendations'])->name('notes.index');
            Route::post('/notes', [OfflinePatientController::class, 'saveRecommendation'])->name('notes.store');
            Route::delete('/', [OfflinePatientController::class, 'archive'])->name('archive');
        });
    });
    Route::post('/shares', [ShareController::class, 'store'])->name('shares.store');
    Route::put('/shares/{specialist}', [ShareController::class, 'update'])
        ->whereUuid('specialist')
        ->name('shares.update');
    Route::delete('/shares/{specialist}', [ShareController::class, 'destroy'])
        ->whereUuid('specialist')
        ->name('shares.destroy');

    // A missing patient or record is refused exactly like a forbidden one, so the
    // responses never reveal which records exist.
    Route::prefix('/patients/{patient}')
        ->whereUuid(['patient', 'prosthesis', 'specialistNote'])
        ->scopeBindings()
        ->missing(fn () => throw new AuthorizationException)
        ->can('viewRecords', 'patient')
        ->name('patients.')
        ->group(function (): void {
            Route::get('/card', [PatientCardController::class, 'show'])->name('card.show');
            Route::get('/private-note', [PatientCardController::class, 'privateNote'])->name('private-note.show');
            Route::post('/private-note', [PatientCardController::class, 'savePrivateNote'])->name('private-note.save');
            Route::get('/prostheses', [PatientProsthesisController::class, 'index'])
                ->name('prostheses.index');
            Route::get('/prostheses/{prosthesis}', [PatientProsthesisController::class, 'show'])
                ->can('view', 'prosthesis')
                ->name('prostheses.show');
            Route::get('/notes', [SpecialistNoteController::class, 'index'])
                ->name('notes.index');
            Route::post('/notes', [SpecialistNoteController::class, 'store'])
                ->can('create', [SpecialistNote::class, 'patient'])
                ->name('notes.store');
            Route::put('/notes/{specialistNote}', [SpecialistNoteController::class, 'update'])
                ->can('update', 'specialistNote')
                ->name('notes.update');
        });
});
