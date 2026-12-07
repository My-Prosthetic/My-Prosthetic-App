<?php

namespace App\Enums;

enum ComponentType: string
{
    case SOCKET = 'socket';
    case LINER = 'liner';
    case HIP = 'hip';
    case KNEE = 'knee';
    case FOOT = 'foot';
    case ELBOW = 'elbow';
    case WRIST = 'wrist';
    case HAND = 'hand';
    case ELECTRODES = 'electrodes';
    case MECHANICAL = 'mechanical';
    case ADAPTER = 'adapter';
    case SUSPENSION = 'suspension';
    case COSMETIC = 'cosmetic';
    case OTHER = 'other';
}
